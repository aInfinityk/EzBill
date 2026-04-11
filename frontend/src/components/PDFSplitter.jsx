import { useState, useRef } from 'react';

export default function PDFSplitter() {
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');
  const [savedPathUI, setSavedPathUI] = useState('');
  const fileInputRef = useRef(null);

  const handleDragOver = (e) => {
    e.preventDefault();
    e.currentTarget.classList.add('active');
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.currentTarget.classList.remove('active');
  };

  const addFiles = (newFiles) => {
    const pdfs = Array.from(newFiles).filter(f => f.type === 'application/pdf');
    if (pdfs.length > 0) {
      setFiles(prev => [...prev, ...pdfs]);
      setStatus('');
    } else {
      setStatus('Please drop valid PDF files only.');
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.currentTarget.classList.remove('active');
    if (e.dataTransfer.files) {
      addFiles(e.dataTransfer.files);
    }
  };

  const handleFileChange = (e) => {
    if (e.target.files) {
      addFiles(e.target.files);
    }
  };

  const removeFile = (indexToRemove) => {
    setFiles(files.filter((_, i) => i !== indexToRemove));
  };

  const processSplit = async () => {
    if (files.length === 0) return;

    setLoading(true);
    setStatus('Processing PDFs (this might take a few seconds)...');

    const formData = new FormData();
    files.forEach(file => {
        formData.append('files', file);
    });

    try {
      const res = await fetch('http://127.0.0.1:8000/api/split-pdf', {
        method: 'POST',
        body: formData,
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => null);
        throw new Error(errorData?.detail || "Failed to split PDFs. Check server logs.");
      }

      const data = await res.json();
      if (data.saved_path) {
          setStatus(`Successfully split! Saved strictly into: ${data.saved_path}`);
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
      await fetch('http://127.0.0.1:8000/api/open-folder', {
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
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current.click()}
      >
        <div className="drop-icon">📄</div>
        <h3>Drag & Drop your Tally PDFs here</h3>
        <p style={{ marginTop: '0.5rem', color: 'var(--text-muted)' }}>Or click to browse files</p>
      </div>

      <input 
        type="file" 
        accept="application/pdf"
        ref={fileInputRef} 
        style={{ display: 'none' }} 
        onChange={handleFileChange}
        multiple
      />

      {files.length > 0 && (
        <div style={{ marginBottom: '1.5rem' }}>
          <h4>Queued Files:</h4>
          <ul style={{ listStyle: 'none', marginTop: '0.5rem' }}>
            {files.map((file, i) => (
              <li key={i} style={{ display: 'flex', justifyContent: 'space-between', background: 'rgba(255,255,255,0.05)', padding: '0.5rem 1rem', borderRadius: '8px', marginBottom: '0.5rem' }}>
                <span style={{ color: 'var(--primary)', textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>{file.name}</span>
                <button 
                  onClick={(e) => { e.stopPropagation(); removeFile(i); }}
                  style={{ background: 'transparent', border: 'none', color: '#f87171', cursor: 'pointer', fontWeight: 'bold' }}
                >
                  ❌
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {status && (
        <div className={status.includes('Error') ? "alert-error mb-2" : "alert-success mb-2"}>
          {status}
        </div>
      )}

      {savedPathUI && (
        <button 
          className="secondary-btn mb-2" 
          onClick={handleOpenFolder} 
          style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
        >
          📂 Open in Windows Explorer
        </button>
      )}

      <button className="primary-btn pulse" onClick={processSplit} disabled={files.length === 0 || loading}>
        {loading ? '⏳ Processing...' : '✂️ Split All & Download ZIP'}
      </button>
    </div>
  );
}
