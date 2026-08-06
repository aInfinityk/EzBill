// Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
import { useState, useRef, useEffect } from 'react';

const API_BASE = '/api';

const HIGHLIGHT_PRESETS = [
  { name: 'Yellow',  hex: '#FFFF99' },
  { name: 'Green',   hex: '#B5FFB5' },
  { name: 'Pink',    hex: '#FFB5D8' },
  { name: 'Blue',    hex: '#B5D8FF' },
  { name: 'Orange',  hex: '#FFD8A8' },
  { name: 'Lavender',hex: '#D8B5FF' },
];

export default function PDFSplitter({ settings, onStatus }) {
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [savedPathUI, setSavedPathUI] = useState('');
  const [fileCount, setFileCount] = useState(0);
  const fileInputRef = useRef(null);

  // Tool toggles
  const [enableRename, setEnableRename] = useState(true);
  const [enableHighlight, setEnableHighlight] = useState(false);
  const [highlightColor, setHighlightColor] = useState('#FFFF99');

  // Output path
  const [outputPath, setOutputPath] = useState('');
  const [editingPath, setEditingPath] = useState(false);
  const [pathDraft, setPathDraft] = useState('');

  // Sync saved output path from global settings prop instantly
  useEffect(() => {
    if (settings) {
      const savedPath = settings.studio_output_path || settings.save_path || '';
      setOutputPath(savedPath);
      setPathDraft(savedPath);
    }
  }, [settings]);

  const addFiles = (newFiles) => {
    const pdfs = Array.from(newFiles).filter(f => f.type === 'application/pdf');
    if (pdfs.length > 0) {
      setFiles(prev => [...prev, ...pdfs]);
      setSavedPathUI('');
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

  const processDocuments = async () => {
    if (files.length === 0) return;

    setLoading(true);
    setSavedPathUI('');
    onStatus('Processing documents...', 'loading');

    const formData = new FormData();
    files.forEach(file => formData.append('files', file));
    formData.append('enable_rename', String(enableRename));
    formData.append('enable_highlight', String(enableHighlight));
    formData.append('highlight_color', highlightColor);
    formData.append('output_path', outputPath);

    try {
      const res = await fetch(`${API_BASE}/process-pdf`, { method: 'POST', body: formData });
      if (!res.ok) {
        const errorData = await res.json().catch(() => null);
        throw new Error(errorData?.detail || "Processing failed.");
      }
      const data = await res.json();
      if (data.saved_path) {
        const toolsUsed = [
          'Split',
          enableRename && 'Renamed',
          enableHighlight && 'Highlighted'
        ].filter(Boolean).join(' + ');
        onStatus(`${toolsUsed} — ${data.file_count} files processed successfully.`, 'success');
        setSavedPathUI(data.saved_path);
        setFileCount(data.file_count);
        setFiles([]);
      } else {
        throw new Error("Processing response invalid.");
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

  const saveOutputPath = async (newPath) => {
    setOutputPath(newPath);
    setEditingPath(false);
    try {
      const settings = await fetch(`${API_BASE}/settings`).then(r => r.json());
      settings.studio_output_path = newPath;
      await fetch(`${API_BASE}/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings)
      });
    } catch (err) {
      console.error("Failed to save output path", err);
    }
  };

  return (
    <div className="animate-fade-in">
      <div className="page-header">
        <h1 className="page-title">Document Studio</h1>
        <p className="page-subtitle">Process, enhance & organize your invoices</p>
      </div>

      {/* Drop Zone */}
      <div 
        className="drop-zone"
        onDragOver={(e) => { e.preventDefault(); e.currentTarget.classList.add('active'); }}
        onDragLeave={(e) => { e.preventDefault(); e.currentTarget.classList.remove('active'); }}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current.click()}
      >
        <div className="drop-icon">📄</div>
        <h3>Drop PDF invoices here</h3>
        <p className="text-muted mt-2">Or click to browse • Multi-page PDFs will be auto-split</p>
      </div>

      <input type="file" accept="application/pdf" multiple ref={fileInputRef} style={{ display: 'none' }} onChange={handleFileChange} />

      {/* File Queue */}
      {files.length > 0 && (
        <div className="file-list mb-2 animate-fade-in">
          <h4>Document Queue ({files.length}):</h4>
          {files.map((file, i) => (
            <div key={i} className="file-item">
              <span className="file-info">📄 {file.name}</span>
              <button className="icon-btn" onClick={(e) => { e.stopPropagation(); removeFile(i); }}>❌</button>
            </div>
          ))}
        </div>
      )}

      {/* Tool Configuration Panel */}
      <div className="glass-panel no-pop" style={{ padding: '1.25rem', marginBottom: '1rem', marginTop: files.length > 0 ? '0' : '1rem' }}>
        <h4 style={{ marginBottom: '1rem', fontSize: '0.95rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          ⚡ Processing Tools
        </h4>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* Auto-Rename Toggle */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.75rem 1rem', borderRadius: '10px', background: enableRename ? 'rgba(99, 102, 241, 0.08)' : 'rgba(255,255,255,0.02)', border: `1px solid ${enableRename ? 'rgba(99, 102, 241, 0.25)' : 'rgba(255,255,255,0.06)'}`, transition: 'all 0.3s ease' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <span style={{ fontSize: '1.3rem' }}>✏️</span>
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.85rem', color: enableRename ? 'var(--text-light)' : 'var(--text-muted)' }}>Auto-Rename</div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>Extract buyer name & invoice number from Tally PDFs</div>
              </div>
            </div>
            <label className="toggle-switch" style={{ position: 'relative', display: 'inline-block', width: '44px', height: '24px', flexShrink: 0 }}>
              <input type="checkbox" checked={enableRename} onChange={e => setEnableRename(e.target.checked)} style={{ opacity: 0, width: 0, height: 0 }} />
              <span style={{
                position: 'absolute', cursor: 'pointer', top: 0, left: 0, right: 0, bottom: 0,
                background: enableRename ? 'var(--primary)' : 'rgba(255,255,255,0.15)',
                borderRadius: '24px', transition: 'all 0.3s ease',
              }}>
                <span style={{
                  position: 'absolute', content: '""', height: '18px', width: '18px',
                  left: enableRename ? '23px' : '3px', bottom: '3px',
                  background: 'white', borderRadius: '50%', transition: 'all 0.3s ease',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.3)'
                }} />
              </span>
            </label>
          </div>

          {/* Highlight Remarks Toggle */}
          <div style={{ borderRadius: '10px', background: enableHighlight ? 'rgba(250, 204, 21, 0.08)' : 'rgba(255,255,255,0.02)', border: `1px solid ${enableHighlight ? 'rgba(250, 204, 21, 0.25)' : 'rgba(255,255,255,0.06)'}`, transition: 'all 0.3s ease', overflow: 'hidden' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.75rem 1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <span style={{ fontSize: '1.3rem' }}>🖍️</span>
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.85rem', color: enableHighlight ? 'var(--text-light)' : 'var(--text-muted)' }}>Highlight Remarks</div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>Mark the remarks section with a highlighter color</div>
                </div>
              </div>
              <label className="toggle-switch" style={{ position: 'relative', display: 'inline-block', width: '44px', height: '24px', flexShrink: 0 }}>
                <input type="checkbox" checked={enableHighlight} onChange={e => setEnableHighlight(e.target.checked)} style={{ opacity: 0, width: 0, height: 0 }} />
                <span style={{
                  position: 'absolute', cursor: 'pointer', top: 0, left: 0, right: 0, bottom: 0,
                  background: enableHighlight ? '#FACC15' : 'rgba(255,255,255,0.15)',
                  borderRadius: '24px', transition: 'all 0.3s ease',
                }}>
                  <span style={{
                    position: 'absolute', height: '18px', width: '18px',
                    left: enableHighlight ? '23px' : '3px', bottom: '3px',
                    background: 'white', borderRadius: '50%', transition: 'all 0.3s ease',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.3)'
                  }} />
                </span>
              </label>
            </div>

            {/* Color Picker Panel — revealed when highlight is ON */}
            {enableHighlight && (
              <div style={{ padding: '0.75rem 1rem 1rem', borderTop: '1px solid rgba(255,255,255,0.06)', animation: 'fadeInDown 0.3s ease' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem', flexWrap: 'wrap' }}>
                  {/* Preset Swatches */}
                  <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                    {HIGHLIGHT_PRESETS.map(preset => (
                      <button
                        key={preset.hex}
                        title={preset.name}
                        onClick={() => setHighlightColor(preset.hex)}
                        style={{
                          width: '28px', height: '28px', borderRadius: '50%',
                          background: preset.hex, border: highlightColor === preset.hex ? '3px solid var(--text-light)' : '2px solid rgba(255,255,255,0.15)',
                          cursor: 'pointer', transition: 'all 0.2s ease',
                          transform: highlightColor === preset.hex ? 'scale(1.15)' : 'scale(1)',
                          boxShadow: highlightColor === preset.hex ? `0 0 10px ${preset.hex}80` : 'none',
                        }}
                      />
                    ))}
                    {/* Custom Color Picker */}
                    <div style={{ position: 'relative', marginLeft: '0.25rem' }}>
                      <input
                        type="color"
                        value={highlightColor}
                        onChange={e => setHighlightColor(e.target.value)}
                        style={{
                          width: '28px', height: '28px', border: 'none', borderRadius: '50%',
                          cursor: 'pointer', padding: 0, background: 'transparent',
                        }}
                        title="Custom color"
                      />
                    </div>
                  </div>

                  {/* Live Preview */}
                  <div style={{
                    flex: 1, minWidth: '200px', background: '#FFFFFF', borderRadius: '8px',
                    padding: '0.6rem 0.85rem', fontFamily: 'serif', fontSize: '0.78rem',
                    color: '#000', lineHeight: 1.5,
                    boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.08)',
                  }}>
                    <span style={{ fontStyle: 'italic', color: '#555' }}>Remarks:</span>
                    <br />
                    <span style={{ background: highlightColor + '99', padding: '1px 2px', transition: 'background 0.3s ease' }}>
                      GST FILING FEE FOR THE MONTH OF JUNE 2026
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Output Path Section */}
      <div className="glass-panel no-pop" style={{ padding: '0.85rem 1rem', marginBottom: '1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flex: 1, minWidth: 0 }}>
          <span style={{ fontSize: '1.1rem', flexShrink: 0 }}>📂</span>
          {editingPath ? (
            <input
              type="text"
              value={pathDraft}
              onChange={e => setPathDraft(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') saveOutputPath(pathDraft);
                if (e.key === 'Escape') { setEditingPath(false); setPathDraft(outputPath); }
              }}
              autoFocus
              placeholder="e.g. C:\Users\Downloads\Bills"
              style={{ flex: 1, padding: '0.3rem 0.5rem', fontSize: '0.78rem', background: 'rgba(255,255,255,0.08)', border: '1px solid var(--primary)', borderRadius: '6px', color: 'var(--text-light)' }}
            />
          ) : (
            <span
              style={{ fontSize: '0.78rem', color: outputPath ? 'var(--text-light)' : 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}
              title={outputPath || 'Default (Downloads)'}
            >
              {outputPath || 'Default — Downloads folder'}
            </span>
          )}
        </div>
        {editingPath ? (
          <div style={{ display: 'flex', gap: '0.35rem', flexShrink: 0 }}>
            <button className="icon-btn" onClick={() => saveOutputPath(pathDraft)} title="Save" style={{ fontSize: '0.85rem' }}>✅</button>
            <button className="icon-btn" onClick={() => { setEditingPath(false); setPathDraft(outputPath); }} title="Cancel" style={{ fontSize: '0.85rem' }}>❌</button>
          </div>
        ) : (
          <button
            className="icon-btn"
            onClick={() => { setEditingPath(true); setPathDraft(outputPath); }}
            title="Change output folder"
            style={{ fontSize: '0.78rem', padding: '0.25rem 0.5rem', background: 'rgba(255,255,255,0.06)', borderRadius: '6px', color: 'var(--text-muted)' }}
          >
            Change
          </button>
        )}
      </div>

      {/* Result Section */}
      {savedPathUI && (
        <div className="glass-panel no-pop animate-fade-in" style={{ padding: '1rem', marginBottom: '1rem', background: 'rgba(52, 211, 153, 0.06)', border: '1px solid rgba(52, 211, 153, 0.2)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#34d399', marginBottom: '0.25rem' }}>✅ Processing Complete</div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{fileCount} files → {savedPathUI.split('\\').pop() || savedPathUI.split('/').pop()}</div>
            </div>
            <button className="secondary-btn" onClick={handleOpenFolder} style={{ padding: '0.4rem 0.85rem', fontSize: '0.78rem' }}>
              📂 Open in Explorer
            </button>
          </div>
        </div>
      )}

      {/* Process Button */}
      <button className="primary-btn pulse" onClick={processDocuments} disabled={files.length === 0 || loading}>
        {loading ? '⏳ Processing...' : '🚀 Process Documents'}
      </button>
    </div>
  );
}
