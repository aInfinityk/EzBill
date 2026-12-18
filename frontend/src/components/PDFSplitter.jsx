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

export default function PDFSplitter({ settings, onStatus, onPatchSettings }) {
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [savedPathUI, setSavedPathUI] = useState('');
  const [fileCount, setFileCount] = useState(0);
  const fileInputRef = useRef(null);
  const colorSaveTimerRef = useRef(null);

  // Tool toggles (hydrated from backend settings with localStorage fallback)
  const [enableRename, setEnableRename] = useState(() => {
    if (typeof settings?.studio_enable_rename === 'boolean') return settings.studio_enable_rename;
    const cached = localStorage.getItem('studio_enable_rename');
    return cached !== null ? cached === 'true' : true;
  });
  const [enableHighlight, setEnableHighlight] = useState(() => {
    if (typeof settings?.studio_enable_highlight === 'boolean') return settings.studio_enable_highlight;
    const cached = localStorage.getItem('studio_enable_highlight');
    return cached !== null ? cached === 'true' : false;
  });
  const [highlightColor, setHighlightColor] = useState(() => {
    return settings?.studio_highlight_color || localStorage.getItem('studio_highlight_color') || '#FFFF99';
  });

  // Output path
  const [outputPath, setOutputPath] = useState('');
  const [editingPath, setEditingPath] = useState(false);
  const [pathDraft, setPathDraft] = useState('');
  const editingPathRef = useRef(false);
  editingPathRef.current = editingPath;

  const persistStudioSettings = (updates) => {
    if ('studio_enable_rename' in updates) {
      localStorage.setItem('studio_enable_rename', String(updates.studio_enable_rename));
    }
    if ('studio_enable_highlight' in updates) {
      localStorage.setItem('studio_enable_highlight', String(updates.studio_enable_highlight));
    }
    if ('studio_highlight_color' in updates) {
      localStorage.setItem('studio_highlight_color', updates.studio_highlight_color);
    }
    if (onPatchSettings) {
      onPatchSettings(updates);
    } else {
      fetch(`${API_BASE}/settings`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates)
      }).catch(err => console.error("Failed to save Document Studio settings", err));
    }
  };

  // Sync saved Document Studio preferences from global settings prop
  useEffect(() => {
    if (!settings) return;
    if (typeof settings.studio_enable_rename === 'boolean') {
      setEnableRename(settings.studio_enable_rename);
      localStorage.setItem('studio_enable_rename', String(settings.studio_enable_rename));
    }
    if (typeof settings.studio_enable_highlight === 'boolean') {
      setEnableHighlight(settings.studio_enable_highlight);
      localStorage.setItem('studio_enable_highlight', String(settings.studio_enable_highlight));
    }
    if (settings.studio_highlight_color) {
      setHighlightColor(settings.studio_highlight_color);
      localStorage.setItem('studio_highlight_color', settings.studio_highlight_color);
    }
    const savedPath = settings.studio_output_path || settings.save_path || '';
    setOutputPath(savedPath);
    if (!editingPathRef.current) {
      setPathDraft(savedPath);
    }
  }, [settings]);

  useEffect(() => {
    return () => {
      if (colorSaveTimerRef.current) clearTimeout(colorSaveTimerRef.current);
    };
  }, []);

  const handleToggleRename = (checked) => {
    setEnableRename(checked);
    persistStudioSettings({ studio_enable_rename: checked });
  };

  const handleToggleHighlight = (checked) => {
    setEnableHighlight(checked);
    persistStudioSettings({ studio_enable_highlight: checked });
  };

  const handleSelectHighlightColor = (hex, debounce = false) => {
    setHighlightColor(hex);
    if (colorSaveTimerRef.current) clearTimeout(colorSaveTimerRef.current);
    if (debounce) {
      colorSaveTimerRef.current = setTimeout(() => {
        persistStudioSettings({ studio_highlight_color: hex });
      }, 250);
    } else {
      persistStudioSettings({ studio_highlight_color: hex });
    }
  };

  const addFiles = (newFiles) => {
    const pdfs = Array.from(newFiles).filter(
      f => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
    );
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
    e.target.value = '';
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
      const res = await fetch(`${API_BASE}/open-folder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: savedPathUI })
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        onStatus(data.detail || 'Could not open output folder.', 'error');
      }
    } catch (err) {
      console.error("Failed to open directory", err);
      onStatus('Could not open output folder.', 'error');
    }
  };

  const saveOutputPath = async (newPath) => {
    const trimmed = (newPath || '').trim();
    setOutputPath(trimmed);
    setPathDraft(trimmed);
    setEditingPath(false);
    persistStudioSettings({ studio_output_path: trimmed });
  };

  const handleBrowseFolder = async () => {
    try {
      if (window.pywebview && window.pywebview.api) {
        const picked = await window.pywebview.api.pick_folder();
        if (picked) {
          saveOutputPath(picked);
        }
      } else {
        setEditingPath(true);
        setPathDraft(outputPath);
      }
    } catch (err) {
      console.error("Folder picker failed", err);
      onStatus('Could not open folder picker.', 'error');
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
              <button type="button" className="icon-btn" aria-label={`Remove ${file.name}`} title="Remove file" onClick={(e) => { e.stopPropagation(); removeFile(i); }}>❌</button>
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
              <input type="checkbox" checked={enableRename} onChange={e => handleToggleRename(e.target.checked)} style={{ opacity: 0, width: 0, height: 0 }} />
              <span style={{
                position: 'absolute', cursor: 'pointer', top: 0, left: 0, right: 0, bottom: 0,
                background: enableRename ? 'var(--primary)' : 'var(--toggle-off-bg, rgba(148, 163, 184, 0.35))',
                borderRadius: '24px', transition: 'all 0.25s ease',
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
                <input type="checkbox" checked={enableHighlight} onChange={e => handleToggleHighlight(e.target.checked)} style={{ opacity: 0, width: 0, height: 0 }} />
                <span style={{
                  position: 'absolute', cursor: 'pointer', top: 0, left: 0, right: 0, bottom: 0,
                  background: enableHighlight ? '#FACC15' : 'var(--toggle-off-bg, rgba(148, 163, 184, 0.35))',
                  borderRadius: '24px', transition: 'all 0.25s ease',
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
                        type="button"
                        key={preset.hex}
                        title={preset.name}
                        aria-label={`Highlight color ${preset.name}`}
                        onClick={() => handleSelectHighlightColor(preset.hex, false)}
                        style={{
                          width: '28px', height: '28px', borderRadius: '50%',
                          background: preset.hex, border: highlightColor === preset.hex ? '3px solid var(--text-light)' : '2px solid var(--glass-border)',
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
                        onChange={e => handleSelectHighlightColor(e.target.value, true)}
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
              style={{ flex: 1, padding: '0.3rem 0.5rem', fontSize: '0.78rem', background: 'var(--input-bg)', border: '1px solid var(--primary)', borderRadius: '6px', color: 'var(--text-light)' }}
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
          <div style={{ display: 'flex', gap: '0.4rem', flexShrink: 0 }}>
            {window.pywebview && window.pywebview.api && (
              <button
                type="button"
                className="icon-btn"
                onClick={handleBrowseFolder}
                title="Browse folder"
                style={{ fontSize: '0.78rem', padding: '0.25rem 0.55rem', background: 'var(--input-bg)', border: '1px solid var(--glass-border)', borderRadius: '6px', color: 'var(--text-light)' }}
              >
                Browse
              </button>
            )}
            <button
              type="button"
              className="icon-btn"
              onClick={() => { setEditingPath(true); setPathDraft(outputPath); }}
              title="Edit output folder path"
              style={{ fontSize: '0.78rem', padding: '0.25rem 0.55rem', background: 'var(--input-bg)', border: '1px solid var(--glass-border)', borderRadius: '6px', color: 'var(--text-muted)' }}
            >
              Change
            </button>
          </div>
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
      <button type="button" className="primary-btn" onClick={processDocuments} disabled={files.length === 0 || loading}>
        {loading ? '⏳ Processing...' : '🚀 Process Documents'}
      </button>
    </div>
  );
}
