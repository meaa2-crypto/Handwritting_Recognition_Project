import { useState, useRef, useEffect } from 'react';
import './ImageUploader.css';

const ImageUploader = () => {
  const API_URL = 'http://localhost:5000/api';

  const [drawingPrediction, setDrawingPrediction] = useState(null);
  const [drawingLoading, setDrawingLoading] = useState(false);
  const [uploadPrediction, setUploadPrediction] = useState(null);
  const [uploadLoading, setUploadLoading] = useState(false);
  const [isDrawing, setIsDrawing] = useState(false);
  const [lastX, setLastX] = useState(0);
  const [lastY, setLastY] = useState(0);
  const [currentBlob, setCurrentBlob] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [fileInfo, setFileInfo] = useState({
    name: '—',
    size: '—',
    status: 'Prêt à dessiner',
    statusColor: '#a7ffd3'
  });
  const [zoom, setZoom] = useState(8);

  const canvasRef = useRef(null);
  const fileInputRef = useRef(null);
  const previewRef = useRef(null);
  const placeholderRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
  }, []);

  const startDrawing = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    setIsDrawing(true);
    setLastX((e.clientX - rect.left) * scaleX);
    setLastY((e.clientY - rect.top) * scaleY);
  };

  const draw = (e) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;
    const ctx = canvas.getContext('2d');
    ctx.beginPath();
    ctx.moveTo(lastX, lastY);
    ctx.lineTo(x, y);
    ctx.stroke();
    setLastX(x);
    setLastY(y);
  };

  const stopDrawing = () => setIsDrawing(false);

  const clearCanvas = () => {
    const ctx = canvasRef.current.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    setDrawingPrediction(null);
    setFileInfo((p) => ({ ...p, status: 'Prêt à dessiner', statusColor: '#a7ffd3' }));
  };

  const predictDrawing = async () => {
    if (!canvasRef.current) return;
    canvasRef.current.toBlob(async (blob) => {
      const file = new File([blob], 'drawing.png', { type: 'image/png' });
      await recognizeCharacterGeneric(file, setDrawingPrediction, setDrawingLoading, false);
    }, 'image/png');
  };

  const recognizeCharacterGeneric = async (file, setPred, setLoading, updateFileInfo) => {
    const formData = new FormData();
    formData.append('image', file);
    try {
      setLoading(true);
      if (updateFileInfo) {
        setFileInfo((prev) => ({ ...prev, status: 'Analyse en cours...', statusColor: '#cbeafe' }));
      }
      const response = await fetch(`${API_URL}/predict`, { method: 'POST', body: formData });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Erreur lors de la reconnaissance');
      setPred(result);
      if (updateFileInfo) {
        setFileInfo((prev) => ({
          ...prev,
          status: `Reconnu: ${result.prediction} (${(result.confidence * 100).toFixed(1)}%)`,
          statusColor: '#a7ffd3'
        }));
      }
    } catch (e) {
      if (updateFileInfo) {
        setFileInfo((prev) => ({ ...prev, status: `Erreur: ${e.message}` , statusColor: '#ffb3b3' }));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleFile = async (file) => {
    if (!file || !file.type.startsWith('image/')) {
      setFileInfo((prev) => ({ ...prev, status: 'Fichier image invalide', statusColor: '#ffb3b3' }));
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const srcDataUrl = reader.result;
      const image = new Image();
      image.onload = () => {
        // Draw into a 28x28 canvas like the model view, centered and preserving aspect (contain)
        const c = document.createElement('canvas');
        c.width = 28; c.height = 28;
        const ctx = c.getContext('2d');
        // black background (same as drawing canvas)
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, 28, 28);
        const iw = image.width, ih = image.height;
        const scale = Math.min(28 / iw, 28 / ih);
        const dw = Math.max(1, Math.floor(iw * scale));
        const dh = Math.max(1, Math.floor(ih * scale));
        const dx = Math.floor((28 - dw) / 2);
        const dy = Math.floor((28 - dh) / 2);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(image, dx, dy, dw, dh);

        // Insert a DISPLAY canvas scaled to match zoom
        const display = document.createElement('canvas');
        display.width = 28; display.height = 28;
        const dctx = display.getContext('2d');
        dctx.imageSmoothingEnabled = false;
        dctx.drawImage(c, 0, 0);
        display.style.width = `${28 * zoom}px`;
        display.style.height = `${28 * zoom}px`;
        display.style.imageRendering = 'pixelated';

        if (previewRef.current) {
          const preview = previewRef.current;
          // Clean previous content (img or canvas)
          preview.querySelectorAll('img,canvas').forEach(el => el.remove());
          preview.prepend(display);
        }
        if (placeholderRef.current) placeholderRef.current.style.display = 'none';
      };
      image.src = srcDataUrl;
      setFileInfo({ name: file.name, size: humanFileSize(file.size), status: 'Prêt', statusColor: '#cbeafe' });
      setCurrentBlob(dataURLtoBlob(reader.result));
    };
    reader.readAsDataURL(file);
  };

  const humanFileSize = (bytes) => {
    if (!bytes) return '—';
    const units = ['KB','MB','GB'];
    let u = -1; let b = bytes; const thresh = 1024;
    do { b /= thresh; ++u; } while (Math.abs(b) >= thresh && u < units.length - 1);
    return `${b.toFixed(1)} ${units[u] || 'KB'}`;
  };

  const dataURLtoBlob = (dataurl) => {
    const arr = dataurl.split(',');
    const mime = arr[0].match(/:(.*?);/)[1];
    const bstr = atob(arr[1]);
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while (n--) u8arr[n] = bstr.charCodeAt(n);
    return new Blob([u8arr], { type: mime });
  };

  const handleDragOver = (e) => { e.preventDefault(); e.stopPropagation(); setIsDragging(true); };
  const handleDragLeave = (e) => { e.preventDefault(); e.stopPropagation(); setIsDragging(false); };
  const handleDrop = (e) => {
    e.preventDefault(); e.stopPropagation(); setIsDragging(false);
    const dt = e.dataTransfer; if (!dt || !dt.files || dt.files.length === 0) return;
    handleFile(dt.files[0]);
  };
  const handleClick = () => fileInputRef.current?.click();
  const handleFileInput = (e) => { const f = e.target.files?.[0]; if (f) handleFile(f); e.target.value = ''; };

  const handleDownload = () => {
    if (!currentBlob) return;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(currentBlob);
    link.download = fileInfo.name === '—' ? 'image.png' : fileInfo.name;
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  };

  const predictUploaded = async () => {
    if (!currentBlob) return;
    const name = fileInfo.name === '—' ? 'uploaded.png' : fileInfo.name;
    const file = new File([currentBlob], name, { type: 'image/png' });
      await recognizeCharacterGeneric(file, setUploadPrediction, setUploadLoading, true);
    };

    const clearUploaded = () => {
      if (previewRef.current) {
        const preview = previewRef.current;
        const existingImg = preview.querySelector('img');
        if (existingImg) preview.removeChild(existingImg);
      }
      if (placeholderRef.current) {
        placeholderRef.current.style.display = 'block';
      }
      setCurrentBlob(null);
      setUploadPrediction(null);
      setFileInfo({ name: '—', size: '—', status: 'Prêt', statusColor: '#cbeafe' });
    };

    return (
      <div className="min-root">
      <h1 className="min-title">HANDWRITTING RECOGNITION</h1>

      <section className="min-section">
        <h2 className="min-h2">Draw</h2>
        <div className="min-canvas-row">
          <div className="min-canvas">
            <canvas
              ref={canvasRef}
              width={28}
              height={28}
              onMouseDown={startDrawing}
              onMouseMove={draw}
              onMouseUp={stopDrawing}
              onMouseLeave={stopDrawing}
              className="drawing-canvas"
              style={{ width: 28 * zoom, height: 28 * zoom, imageRendering: 'pixelated' }}
            />
          </div>
          <div className="min-pred">
            <div className="min-pred-title">Draw Prediction</div>
            {drawingLoading ? (
              <div className="min-pred-wait">Analyzing…</div>
            ) : drawingPrediction ? (
              <div className="min-pred-value">
                <span className="min-pred-char">{drawingPrediction.prediction}</span>
                <span className="min-pred-conf">{(drawingPrediction.confidence * 100).toFixed(1)}%</span>
              </div>
            ) : (
              <div className="min-pred-placeholder">No prediction yet</div>
            )}
          </div>
        </div>
        <div className="min-row">
          <button onClick={clearCanvas} className="min-btn" disabled={drawingLoading}>Clear</button>
          <button onClick={predictDrawing} className="min-btn primary" disabled={drawingLoading}>Predict</button>
        </div>
      </section>

      <section className="min-section">
        <h2 className="min-h2">Upload</h2>
        <div
          className={`min-drop ${isDragging ? 'hover' : ''}`}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => !uploadLoading && handleClick()}
        >
          <div>
            <div className="min-drop-title">Drop image here</div>
            <div className="min-drop-sub">PNG, JPG, GIF — or paste from clipboard</div>
          </div>
        </div>
        <div className="min-row">
          <label htmlFor="fileInput" className={`min-btn ${uploadLoading ? 'disabled' : ''}`}>Choose file</label>
          <button onClick={handleDownload} className="min-btn" disabled={!currentBlob || uploadLoading}>Download preview</button>
        </div>
        <input id="fileInput" ref={fileInputRef} className="sr-only" type="file" accept="image/*" onChange={handleFileInput} />
      </section>

      <section className="min-section" aria-live="polite">
        <h2 className="min-h2">Image preview</h2>
        <div className="min-canvas-row">
          <div className={`min-preview ${uploadLoading ? 'loading' : ''}`} ref={previewRef} id="preview" aria-busy={uploadLoading}>
            {uploadLoading && (
              <div className="skeleton">
                <div className="bar" />
                <div className="bar short" />
              </div>
            )}
            <div className="placeholder" ref={placeholderRef} id="placeholder">
              <strong>No image yet</strong>
              <span className="tiny">Your preview will appear here</span>
            </div>
          </div>
          <div className="min-pred">
            <div className="min-pred-title">Upload Prediction</div>
            {uploadLoading ? (
              <div className="min-pred-wait">Analyzing…</div>
            ) : uploadPrediction ? (
              <div className="min-pred-value">
                <span className="min-pred-char">{uploadPrediction.prediction}</span>
                <span className="min-pred-conf">{(uploadPrediction.confidence * 100).toFixed(1)}%</span>
              </div>
            ) : (
              <div className="min-pred-placeholder">No prediction yet</div>
            )}
          </div>
        </div>

        <div className="min-row">
          <button onClick={predictUploaded} className="min-btn primary" disabled={!currentBlob || uploadLoading}>Predict</button>
          <button onClick={clearUploaded} className="min-btn" disabled={!currentBlob || uploadLoading}>Clear</button>
        </div>

        <div className="min-meta">
          <div>
            <div className="filename">{fileInfo.name}</div>
            <div className="tiny">{fileInfo.size}</div>
          </div>
          <div className="tiny" style={{textAlign:'right'}}>
            <div>Status</div>
            <div style={{ fontWeight: 600, color: fileInfo.statusColor }}>{fileInfo.status}</div>
          </div>
        </div>
      </section>
    </div>
  );
};

export default ImageUploader;
