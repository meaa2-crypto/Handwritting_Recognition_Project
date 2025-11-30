from flask import Flask, request, jsonify
from flask_cors import CORS
import numpy as np
from PIL import Image
import io
import os
from model.inference import load_model, preprocess_image, idx_to_char

app = Flask(__name__)
CORS(app)

# Resolve possible weight locations for the new notebook export
SERVER_DIR = os.path.dirname(__file__)
PROJECT_DIR = os.path.abspath(os.path.join(SERVER_DIR, os.pardir))
CANDIDATE_PATHS = [
    os.path.join(SERVER_DIR, 'model', 'improved_model.npz'),
    os.path.join(SERVER_DIR, 'model', 'model_weights.npz'),  # fallback legacy name
    os.path.join(PROJECT_DIR, 'improved_model.npz'),          # saved next to the notebook
]

WEIGHTS_PATH = next((p for p in CANDIDATE_PATHS if os.path.isfile(p)), CANDIDATE_PATHS[0])
model = load_model(WEIGHTS_PATH)

@app.route('/api/predict', methods=['POST'])
def predict():
    if 'image' not in request.files:
        return jsonify({'error': 'Aucune image fournie'}), 400
    try:
        file = request.files['image']
        if file.filename == '':
            return jsonify({'error': 'Aucun fichier sélectionné'}), 400

        image = Image.open(io.BytesIO(file.read()))
        x = preprocess_image(image)  # shape (784,1)

        if not getattr(model, 'is_loaded', False):
            return jsonify({
                'error': 'Modèle non chargé. Déposez improved_model.npz dans server/model et appelez /api/reload.'
            }), 500

        idx, confidence = model.predict(x)
        char = idx_to_char(idx)
        return jsonify({
            'prediction': char,
            'confidence': float(confidence),
            'class': int(idx)
        })
    except Exception as e:
        return jsonify({'error': f"Erreur lors du traitement de l'image: {str(e)}"}), 500

@app.route('/api/health', methods=['GET'])
def health():
    return jsonify({
        'status': 'ok',
        'model_loaded': bool(getattr(model, 'is_loaded', False)),
        'weights_path': WEIGHTS_PATH,
    })

@app.route('/api/reload', methods=['POST'])
def reload_model():
    global model, WEIGHTS_PATH
    # Prefer the standard location
    preferred = os.path.join(SERVER_DIR, 'model', 'improved_model.npz')
    if os.path.isfile(preferred):
        WEIGHTS_PATH = preferred
    else:
        # fallback to first existing candidate
        WEIGHTS_PATH = next((p for p in CANDIDATE_PATHS if os.path.isfile(p)), preferred)
    model = load_model(WEIGHTS_PATH)
    return jsonify({
        'ok': True,
        'model_loaded': bool(getattr(model, 'is_loaded', False)),
        'weights_path': WEIGHTS_PATH
    })

@app.route('/api/bootstrap_random', methods=['POST'])
def bootstrap_random():
    """Generate random weights (36 classes) for wiring tests."""
    try:
        H = 256
        W1 = np.random.randn(H, 784).astype('float32') * 0.01
        B1 = np.zeros((H, 1), dtype='float32')
        W2 = np.random.randn(36, H).astype('float32') * 0.01
        B2 = np.zeros((36, 1), dtype='float32')

        target = os.path.join(SERVER_DIR, 'model')
        os.makedirs(target, exist_ok=True)
        path = os.path.join(target, 'improved_model.npz')
        np.savez(path, w1=W1, b1=B1, w2=W2, b2=B2)
        return reload_model()
    except Exception as e:
        return jsonify({'ok': False, 'error': str(e)}), 500

if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5000))
    app.run(host='0.0.0.0', port=port, debug=True)
