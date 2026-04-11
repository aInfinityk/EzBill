import { useState, useRef } from 'react';

const API_BASE = '/api';

export default function PDFSplitter() {
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');
  const [savedPathUI, setSavedPathUI] = useState('');
  const fileInputRef = useRef(null);

  const addFiles = (newFiles) => {
    const pdfs = Array.from(newFiles).filter(f => f.type === 'application/pdf');
    if (pdfs.length > 0) {
      setFiles(prev => [...prev, ...pdfs]);
      setStatus('');
    } else {
      setStatus('Error: Please drop valid PDF files only.');
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.currentTarget.classList.remove('active');
    if (e.dataTransfer.files) addFiles(e.dataTransfer.files);
  };

  const handleFileChange = (e) => {
    if (e.target.files) addFiles(e.target.files);
  };

  const removeFile = (idx) => setFiles(files.filter((_, i) => i !== idx));

  const processSplit = async () => {
    if (files.length === 0) return;

    setLoading(true);
    setStatus('Processing PDFs (this might take a few seconds)...');

    const formData = new FormData();
    files.forEach(file => formData.append('files', file));

    try {
      const res = await fetch(`${API_BASE}/split-pdf`, { method: 'POST', body: formData });
      if (!res.ok) {
        const errorData = await res.json().catch(() => null);
        throw new Error(errorData?.detail || "Failed to split PDFs.");
      }
      const data = await res.json();
      if (data.saved_path) {
          setStatus(`Successfully split! Saved into: ${data.saved_path}`);
          setSavedPathUI(data.saved_path);
      } else {
          throw new Error("Invalid response from server.");
      }
    } catch (err) {
      console.error(err);
      setStatus(`Error: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenFolder = async () => {
    try {
      await fetch(`${API_BASE}/open-folder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: savedPathUI })
      });
    } catch (err) {
      console.error("Failed to open folder", err);
    }
  };

  return (
    <div className="animate-fade-in">
      <div className="page-header">
        <h1 className="page-title">Split PDF</h1>
        <p className="page-subtitle">Drop multi-page PDFs here to split them into individual files.</p>
      </div>

      <div 
        className="drop-zone"
        onDragOver={(e) => { e.preventDefault(); e.currentTarget.classList.add('active'); }}
        onDragLeave={(e) => { e.preventDefault(); e.currentTarget.classList.remove('active'); }}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current.click()}
      >
        <div className="drop-icon">📄</div>
        <h3>Drop PDFs here to split</h3>
        <p className="text-muted mt-2">Or click to browse files</p>
      </div>

      <input type="file" accept="application/pdf" multiple ref={fileInputRef} style={{ display: 'none' }} onChange={handleFileChange} />

      {files.length > 0 && (
        <div className="file-list mb-2">
          <h4>Queued Files:</h4>
          {files.map((file, i) => (
            <div key={i} className="file-item">
              <span className="file-info">📄 {file.name}</span>
              <button className="icon-btn" onClick={(e) => { e.stopPropagation(); removeFile(i); }}>❌</button>
            </div>
          ))}
        </div>
      )}

      {status && (
        <div className={status.includes('Error') ? "alert-error mb-2" : "alert-success mb-2"}>
          {status}
        </div>
      )}

      {savedPathUI && (
        <button className="secondary-btn mb-2" onClick={handleOpenFolder} style={{ width: '100%' }}>
          📂 Open in Windows Explorer
        </button>
      )}

      <button className="primary-btn pulse" onClick={processSplit} disabled={files.length === 0 || loading}>
        {loading ? '⏳ Processing...' : '✂️ Split All & Save ZIP'}
      </button>
    </div>
  );
}
