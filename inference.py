import os
import numpy as np
from PIL import Image

# Digits + Uppercase letters mapping (36 classes)
INT_TO_LABEL = {i: ch for i, ch in enumerate(
    list('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ')
)}

class SimpleNN:
    """Two-layer NN (tanh -> softmax) matching the new notebook."""
    def __init__(self, W1=None, B1=None, W2=None, B2=None):
        self.W1 = W1
        self.B1 = B1
        self.W2 = W2
        self.B2 = B2

    @property
    def is_loaded(self):
        return all(v is not None for v in [self.W1, self.B1, self.W2, self.B2])

    def forward(self, X):
        """
        X shape: (784, 1)
        W1: (H, 784), B1: (H, 1)
        W2: (C, H),   B2: (C, 1)
        returns softmax probs shape (C, 1)
        """
        Z1 = self.W1.dot(X) + self.B1
        A1 = np.tanh(Z1)
        Z2 = self.W2.dot(A1) + self.B2
        # softmax with numerical stability
        Z2 = Z2 - np.max(Z2, axis=0, keepdims=True)
        expZ = np.exp(Z2)
        probs = expZ / np.sum(expZ, axis=0, keepdims=True)
        return probs

    def predict(self, X):
        probs = self.forward(X)
        idx = int(np.argmax(probs, axis=0)[0])
        conf = float(probs[idx, 0])
        return idx, conf


def load_model(weights_path: str) -> SimpleNN:
    nn = SimpleNN()
    if not os.path.isfile(weights_path):
        return nn  # not loaded
    try:
        data = np.load(weights_path, allow_pickle=False)
        # Expected keys from new notebook export
        W1 = data['w1']
        B1 = data['b1']
        W2 = data['w2']
        B2 = data['b2']
        # Ensure column vector shapes for biases
        if B1.ndim == 1:
            B1 = B1.reshape(-1, 1)
        if B2.ndim == 1:
            B2 = B2.reshape(-1, 1)
        nn = SimpleNN(W1=W1, B1=B1, W2=W2, B2=B2)
    except Exception:
        # return empty model; caller can handle
        pass
    return nn


def preprocess_image(pil_image: Image.Image) -> np.ndarray:
    """
    Match the new notebook preprocessing:
    - Convert to L (grayscale)
    - Resize to 28x28
    - Do NOT rotate/flip
    - DO NOT invert here: our canvas is white-on-black already after recent UI change
    - Normalize to [0,1]
    - Return shape (784, 1)
    """
    if pil_image.mode != 'L':
        pil_image = pil_image.convert('L')
    img = pil_image.resize((28, 28))
    arr = np.array(img).astype(np.float32) / 255.0
    vec = arr.ravel().reshape(-1, 1)
    return vec


def idx_to_char(idx: int) -> str:
    return INT_TO_LABEL.get(int(idx), '?')
