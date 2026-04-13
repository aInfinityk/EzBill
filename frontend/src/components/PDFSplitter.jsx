import { useState, useRef } from 'react';

const API_BASE = '/api';

export default function PDFSplitter({ onStatus }) {
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [savedPathUI, setSavedPathUI] = useState('');
  const fileInputRef = useRef(null);

  const addFiles = (newFiles) => {
    const pdfs = Array.from(newFiles).filter(f => f.type === 'application/pdf');
    if (pdfs.length > 0) {
      setFiles(prev => [...prev, ...pdfs]);
    } else {
      onStatus('Please select valid PDF documents.', 'error');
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
    onStatus('Executing batch extraction...', 'loading');

    const formData = new FormData();
    files.forEach(file => formData.append('files', file));

    try {
      const res = await fetch(`${API_BASE}/split-pdf`, { method: 'POST', body: formData });
      if (!res.ok) {
        const errorData = await res.json().catch(() => null);
        throw new Error(errorData?.detail || "Batch processing failed.");
      }
      const data = await res.json();
      if (data.saved_path) {
          onStatus('Batch extraction completed successfully.', 'success');
          setSavedPathUI(data.saved_path);
          setFiles([]);
      } else {
          throw new Error("Synchronous response invalid.");
      }
    } catch (err) {
      onStatus(err.message, 'error');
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
      console.error("Failed to open directory", err);
    }
  };

  return (
    <div className="animate-fade-in">
      <div className="page-header">
        <h1 className="page-title">Split PDF</h1>
        <p className="page-subtitle">Batch process multi-page PDFs into individual invoice files.</p>
      </div>

      <div 
        className="drop-zone"
        onDragOver={(e) => { e.preventDefault(); e.currentTarget.classList.add('active'); }}
        onDragLeave={(e) => { e.preventDefault(); e.currentTarget.classList.remove('active'); }}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current.click()}
      >
        <div className="drop-icon">📄</div>
        <h3>Drop PDF batches here</h3>
        <p className="text-muted mt-2">Or click to browse file system</p>
      </div>

      <input type="file" accept="application/pdf" multiple ref={fileInputRef} style={{ display: 'none' }} onChange={handleFileChange} />

      {files.length > 0 && (
        <div className="file-list mb-2 animate-fade-in">
          <h4>Batch Queue:</h4>
          {files.map((file, i) => (
            <div key={i} className="file-item">
              <span className="file-info">📄 {file.name}</span>
              <button className="icon-btn" onClick={(e) => { e.stopPropagation(); removeFile(i); }}>❌</button>
            </div>
          ))}
        </div>
      )}

      {savedPathUI && (
        <button className="secondary-btn mb-2" onClick={handleOpenFolder} style={{ width: '100%' }}>
          📂 Open Archive in Explorer
        </button>
      )}

      <button className="primary-btn pulse" onClick={processSplit} disabled={files.length === 0 || loading}>
        {loading ? '⏳ Processing Batch...' : '✂️ Initiate Extraction'}
      </button>
    </div>
  );
}
