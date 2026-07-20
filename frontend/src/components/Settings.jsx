import { useState, useEffect } from 'react';

const API_BASE = '/api';

export default function Settings({ settings, onStatus, onRefresh }) {
  // We keep a local draft of settings for editing
  const [draft, setDraft] = useState(null);
  const [activeSubTab, setActiveSubTab] = useState('profiles'); // profiles, repository, preferences

  // Sync draft with settings from props whenever settings are refreshed or loaded
  useEffect(() => {
    if (settings) {
      setDraft(JSON.parse(JSON.stringify(settings)));
    }
  }, [settings]);

  const handleSave = async () => {
    try {
      onStatus('Synchronizing system configuration...', 'loading');
      const res = await fetch(`${API_BASE}/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draft)
      });
      const data = await res.json();
      if(data.status === 'success') {
        onStatus('System configuration applied successfully.', 'success');
        onRefresh(); // Trigger global refresh in App.jsx
      }
    } catch(err) {
      onStatus(err.message || 'Failed to apply configuration.', 'error');
    }
  };

  const handleTestConnection = async (senderId) => {
    onStatus('Running connectivity diagnostics...', 'loading');
    try {
      const resp = await fetch(`${API_BASE}/test-connection`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sender_id: senderId })
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.detail || 'Service unreachable');
      onStatus(`Diagnostics Passed: ${data.message}`, 'success');
    } catch (err) {
      onStatus(err.message, 'error');
    }
  };

  // Draft update helpers
  const updateMasterTemplate = (index, field, value) => {
    const newDraft = { ...draft };
    newDraft.master_bill_types[index][field] = value;
    setDraft(newDraft);
  };

  const addMasterTemplate = () => {
    const newDraft = { ...draft };
    const id = "template_" + Date.now();
    // Place at the top
    newDraft.master_bill_types.unshift({ 
      id, 
      name: 'New Service Profile', 
      subject: 'Invoicing - {company}', 
      body: 'Dear {name},',
      _isNew: true // Flag for focus
    });
    setDraft(newDraft);
  };

  const removeMasterTemplate = (index) => {
    if (window.confirm("Are you sure you want to permanently remove this template? This action cannot be undone.")) {
      const newDraft = { ...draft };
      newDraft.master_bill_types.splice(index, 1);
      setDraft(newDraft);
    }
  };

  const updateSender = (index, field, value) => {
    const newDraft = { ...draft };
    newDraft.senders[index][field] = value;
    setDraft(newDraft);
  };

  const addSender = () => {
    const newDraft = { ...draft };
    newDraft.senders.unshift({ 
      id: "sender_" + Date.now(), 
      email: '', 
      app_password: '', 
      company_name: '', 
      assigned_template_ids: [],
      _isNew: true // Flag for focus
    });
    setDraft(newDraft);
  };

  const removeSender = (index) => {
    if (window.confirm("Are you sure you want to delete this sender profile? This will also remove its associated dispatch settings.")) {
      const newDraft = { ...draft };
      newDraft.senders.splice(index, 1);
      setDraft(newDraft);
    }
  };

  const assignTemplate = (senderIndex, templateId) => {
    const newDraft = { ...draft };
    if (!newDraft.senders[senderIndex].assigned_template_ids.includes(templateId)) {
        newDraft.senders[senderIndex].assigned_template_ids.push(templateId);
    }
    setDraft(newDraft);
  };

  const unassignTemplate = (senderIndex, templateId) => {
    const newDraft = { ...draft };
    newDraft.senders[senderIndex].assigned_template_ids = 
        newDraft.senders[senderIndex].assigned_template_ids.filter(id => id !== templateId);
    setDraft(newDraft);
  };

  if (!draft) return <div className="animate-fade-in text-muted">Retrieving system states...</div>;

  return (
    <div className="animate-fade-in">
      <div className="page-header">
        <h1 className="page-title">System Settings</h1>
        <p className="page-subtitle">Configure your service profiles, templates, and global preferences.</p>
      </div>

      <div className="settings-layout">
        <nav className="settings-nav">
          <div className="sticky-actions">
            <button className="primary-btn pulse" onClick={handleSave} style={{ width: '100%' }}>
              Apply Changes
            </button>
          </div>

          <button 
            className={`settings-nav-item ${activeSubTab === 'profiles' ? 'active' : ''}`}
            onClick={() => setActiveSubTab('profiles')}
          >
            👤 Sender Profiles
          </button>
          <button 
            className={`settings-nav-item ${activeSubTab === 'repository' ? 'active' : ''}`}
            onClick={() => setActiveSubTab('repository')}
          >
            📚 Template Repository
          </button>
          <button 
            className={`settings-nav-item ${activeSubTab === 'preferences' ? 'active' : ''}`}
            onClick={() => setActiveSubTab('preferences')}
          >
            ⚙️ App Preferences
          </button>
          <button 
            className={`settings-nav-item ${activeSubTab === 'data' ? 'active' : ''}`}
            onClick={() => setActiveSubTab('data')}
          >
            💾 Data Management
          </button>
        </nav>

        <section className="settings-content">
          
          {/* --- SENDER PROFILES TAB --- */}
          {activeSubTab === 'profiles' && (
            <div className="animate-fade-in">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                <h3>Service Sender Profiles</h3>
                <button className="secondary-btn" style={{ fontSize: '0.8rem' }} onClick={addSender}>+ New Profile</button>
              </div>

              {draft.senders.map((sender, sIdx) => (
                <div key={sender.id} className="glass-panel mb-2" style={{ padding: '1.5rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <div>
                            <h4 style={{ color: 'var(--primary)', marginBottom: '0.25rem' }}>{sender.company_name || 'Unidentified Entity'}</h4>
                            <p className="text-muted" style={{ fontSize: '0.8rem' }}>{sender.email || 'No email configured'}</p>
                        </div>
                        <button className="icon-btn" onClick={() => removeSender(sIdx)}>❌</button>
                    </div>
                    
                    <div className="grid-2 mt-2">
                        <div className="form-group">
                            <label>Display Name</label>
                            <input 
                              type="text" 
                              autoFocus={sender._isNew} 
                              value={sender.company_name} 
                              onChange={(e) => updateSender(sIdx, 'company_name', e.target.value)} 
                              onFocus={() => { if(sender._isNew) delete sender._isNew }}
                            />
                        </div>
                        <div className="form-group">
                            <label>SMTP Email Address</label>
                            <input type="email" value={sender.email} onChange={(e) => updateSender(sIdx, 'email', e.target.value)} />
                        </div>
                    </div>
                    
                    <div className="form-group">
                        <label>Secure App Password</label>
                        <input type="password" value={sender.app_password} onChange={(e) => updateSender(sIdx, 'app_password', e.target.value)} />
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <button className="secondary-btn" style={{ fontSize: '0.75rem', padding: '0.4rem 0.8rem' }} onClick={() => handleTestConnection(sender.id)}>
                            Run Diagnostics
                        </button>
                    </div>

                    {/* --- DIGITAL STAMP & SIGNATURE SECTION --- */}
                    <div style={{ marginTop: '1.5rem', borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: '1rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                            <h5 style={{ fontSize: '0.9rem', color: 'var(--text-light)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                ✍️ Digital Stamp & Signature Placement
                            </h5>
                            <label className="switch-container" style={{ cursor: 'pointer' }}>
                                <input 
                                  type="checkbox" 
                                  className="switch" 
                                  checked={sender.stamp_enabled || false} 
                                  onChange={(e) => updateSender(sIdx, 'stamp_enabled', e.target.checked)} 
                                />
                                <span style={{ fontSize: '0.8rem', color: sender.stamp_enabled ? 'var(--primary)' : 'var(--text-muted)' }}>
                                  {sender.stamp_enabled ? 'Active' : 'Disabled'}
                                </span>
                            </label>
                        </div>

                        {sender.stamp_enabled && (
                            <div className="glass-panel" style={{ padding: '1rem', background: 'rgba(0,0,0,0.2)', marginTop: '0.5rem' }}>
                                <div style={{ display: 'flex', gap: '1.5rem', alignItems: 'center' }}>
                                    <div style={{ width: '120px', height: '80px', border: '1px dashed var(--glass-border)', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(255,255,255,0.02)', overflow: 'hidden', flexShrink: 0 }}>
                                        {sender.stamp_path ? (
                                            <img 
                                              src={sender.stamp_path.startsWith('http') || sender.stamp_path.startsWith('/api') ? sender.stamp_path : `/api/stamp/files/${sender.stamp_path}`} 
                                              alt="Signature Stamp" 
                                              style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} 
                                            />
                                        ) : (
                                            <span className="text-muted" style={{ fontSize: '0.7rem', textAlign: 'center' }}>No Stamp Uploaded</span>
                                        )}
                                    </div>
                                    
                                    <div style={{ flex: 1 }}>
                                        <div style={{ marginBottom: '0.75rem' }}>
                                            <label style={{ fontSize: '0.75rem', marginBottom: '0.25rem', display: 'block' }}>Upload Stamp / Signature (PNG / JPG)</label>
                                            <input 
                                              type="file" 
                                              accept="image/png,image/jpeg,image/webp" 
                                              style={{ fontSize: '0.75rem' }} 
                                              onChange={async (e) => {
                                                  const file = e.target.files[0];
                                                  if (!file) return;
                                                  const fd = new FormData();
                                                  fd.append('file', file);
                                                  try {
                                                      const res = await fetch('/api/stamp/upload', { method: 'POST', body: fd });
                                                      const data = await res.json();
                                                      if (data.status === 'success') {
                                                          updateSender(sIdx, 'stamp_path', data.filename);
                                                          onStatus('Signature stamp uploaded successfully!', 'success');
                                                      } else {
                                                          onStatus(data.detail || 'Upload failed', 'error');
                                                      }
                                                  } catch {
                                                      onStatus('Failed to upload stamp image.', 'error');
                                                  }
                                              }} 
                                            />
                                        </div>

                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.5rem' }}>
                                            <div>
                                                <label style={{ fontSize: '0.7rem' }}>Position</label>
                                                <select 
                                                  style={{ padding: '0.3rem', fontSize: '0.75rem' }} 
                                                  value={sender.stamp_position || 'bottom-right'} 
                                                  onChange={(e) => updateSender(sIdx, 'stamp_position', e.target.value)}
                                                >
                                                    <option value="bottom-right">Bottom Right</option>
                                                    <option value="bottom-left">Bottom Left</option>
                                                    <option value="top-right">Top Right</option>
                                                    <option value="top-left">Top Left</option>
                                                    <option value="center">Center</option>
                                                </select>
                                            </div>
                                            <div>
                                                <label style={{ fontSize: '0.7rem' }}>Stamp Size</label>
                                                <select 
                                                  style={{ padding: '0.3rem', fontSize: '0.75rem' }} 
                                                  value={sender.stamp_scale || 0.25} 
                                                  onChange={(e) => updateSender(sIdx, 'stamp_scale', parseFloat(e.target.value))}
                                                >
                                                    <option value={0.15}>Small (15%)</option>
                                                    <option value={0.25}>Medium (25%)</option>
                                                    <option value={0.35}>Large (35%)</option>
                                                    <option value={0.50}>Extra Large (50%)</option>
                                                </select>
                                            </div>
                                            <div>
                                                <label style={{ fontSize: '0.7rem' }}>Target Pages</label>
                                                <select 
                                                  style={{ padding: '0.3rem', fontSize: '0.75rem' }} 
                                                  value={sender.stamp_pages || 'all'} 
                                                  onChange={(e) => updateSender(sIdx, 'stamp_pages', e.target.value)}
                                                >
                                                    <option value="all">All Pages</option>
                                                    <option value="first">First Page Only</option>
                                                    <option value="last">Last Page Only</option>
                                                </select>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>

                    <div style={{ marginTop: '1.5rem', borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: '1rem' }}>
                        <h5 className="mb-2" style={{ fontSize: '0.9rem' }}>📦 Assigned Service Packages</h5>
                        <div style={{ display: 'flex', gap: '1rem' }}>
                            <div style={{ flex: 1 }}>
                                <p className="text-muted mb-1" style={{ fontSize: '0.7rem' }}>Available in Repository</p>
                                <div className="glass-panel" style={{ maxHeight: '180px', overflowY: 'auto', padding: '0.25rem', background: 'rgba(0,0,0,0.2)' }}>
                                    {draft.master_bill_types
                                      .filter(bt => !sender.assigned_template_ids.includes(bt.id))
                                      .map(bt => (
                                        <div key={bt.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.4rem', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                                            <span style={{ fontSize: '0.75rem' }}>{bt.name}</span>
                                            <button className="icon-btn" style={{ color: 'var(--primary)' }} onClick={() => assignTemplate(sIdx, bt.id)}>➕</button>
                                        </div>
                                    ))}
                                </div>
                            </div>
                            <div style={{ flex: 1 }}>
                                <p className="text-muted mb-1" style={{ fontSize: '0.7rem' }}>Currently Active</p>
                                <div className="glass-panel" style={{ maxHeight: '180px', overflowY: 'auto', padding: '0.25rem', background: 'rgba(139, 92, 246, 0.05)' }}>
                                    {draft.master_bill_types
                                      .filter(bt => sender.assigned_template_ids.includes(bt.id))
                                      .map(bt => (
                                        <div key={bt.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.4rem', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                                            <span style={{ fontSize: '0.75rem' }}>{bt.name}</span>
                                            <button className="icon-btn" style={{ color: '#ef4444' }} onClick={() => unassignTemplate(sIdx, bt.id)}>➖</button>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
              ))}
            </div>
          )}

          {/* --- REPOSITORY TAB --- */}
          {activeSubTab === 'repository' && (
            <div className="animate-fade-in">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                  <div>
                      <h3>Template Recipe Repository</h3>
                      <p className="text-muted" style={{ fontSize: '0.8rem' }}>Centralized storage for all email communication formats.</p>
                  </div>
                  <button className="secondary-btn" onClick={addMasterTemplate}>+ New Recipe</button>
              </div>
              
              <div className="grid-2">
                  {draft.master_bill_types.map((template, idx) => (
                      <div key={template.id} className="glass-panel" style={{ padding: '1rem', background: 'rgba(255,255,255,0.03)', position: 'relative' }}>
                          <button className="icon-btn" style={{ position: 'absolute', top: '0.5rem', right: '0.5rem' }} onClick={() => removeMasterTemplate(idx)}>❌</button>
                          <div className="form-group">
                              <label style={{ fontSize: '0.7rem' }}>Package Identifier</label>
                              <input 
                                type="text" 
                                autoFocus={template._isNew}
                                style={{ padding: '0.4rem' }} 
                                value={template.name} 
                                onChange={(e) => updateMasterTemplate(idx, 'name', e.target.value)} 
                                onFocus={() => { if(template._isNew) delete template._isNew }}
                              />
                          </div>
                          <div className="form-group">
                              <label style={{ fontSize: '0.7rem' }}>Subject Header (Supports placeholders)</label>
                              <input type="text" style={{ padding: '0.4rem' }} value={template.subject} onChange={(e) => updateMasterTemplate(idx, 'subject', e.target.value)} />
                          </div>
                          <div className="form-group">
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                                <span style={{ fontSize: '0.7rem', fontWeight: 500, color: 'var(--text-muted)' }}>Email Content</span>
                                <div style={{ display: 'flex', gap: '0.4rem', pointerEvents: 'none' }}>
                                  <button 
                                    type="button" 
                                    className="icon-btn" 
                                    title="Insert Client Name" 
                                    onClick={(e) => { e.stopPropagation(); updateMasterTemplate(idx, 'body', template.body + '{name}'); }} 
                                    style={{ width: 'auto', display: 'inline-flex', fontSize: '0.6rem', padding: '3px 8px', background: 'rgba(139, 92, 246, 0.15)', borderRadius: '4px', color: 'var(--primary)', border: '1px solid rgba(139, 92, 246, 0.2)', pointerEvents: 'auto' }}
                                  >
                                    +{'{name}'}
                                  </button>
                                  <button 
                                    type="button" 
                                    className="icon-btn" 
                                    title="Insert My Company" 
                                    onClick={(e) => { e.stopPropagation(); updateMasterTemplate(idx, 'body', template.body + '{company}'); }} 
                                    style={{ width: 'auto', display: 'inline-flex', fontSize: '0.6rem', padding: '3px 8px', background: 'rgba(139, 92, 246, 0.15)', borderRadius: '4px', color: 'var(--primary)', border: '1px solid rgba(139, 92, 246, 0.2)', pointerEvents: 'auto' }}
                                  >
                                    +{'{company}'}
                                  </button>
                                </div>
                              </div>
                              <textarea rows="6" style={{ padding: '0.4rem', fontSize: '0.85rem', lineHeight: '1.5' }} value={template.body} onChange={(e) => updateMasterTemplate(idx, 'body', e.target.value)} placeholder="Dear {name}, please find attached..." />
                          </div>
                      </div>
                  ))}
              </div>
            </div>
          )}

          {/* --- PREFERENCES TAB --- */}
          {activeSubTab === 'preferences' && (
            <div className="animate-fade-in glass-panel" style={{ padding: '2rem' }}>
              <h3>Global Preferences</h3>
              <p className="text-muted mb-2" style={{ fontSize: '0.8rem' }}>System-wide settings that affect all accounts.</p>
              
              <div className="toggle-row">
                <div>
                    <p style={{ fontWeight: 500, color: 'var(--text-light)', marginBottom: '0.25rem' }}>Launch on Startup</p>
                    <p className="text-muted" style={{ fontSize: '0.8rem' }}>Automatically start Command Center when Windows boots.</p>
                </div>
                <label className="toggle-switch">
                  <input 
                    type="checkbox" 
                    checked={draft.auto_start || false} 
                    onChange={async (e) => {
                      const enabled = e.target.checked;
                      const newDraft = {...draft, auto_start: enabled};
                      setDraft(newDraft);
                      
                      let registrySuccess = false;
                      if (window.pywebview && window.pywebview.api) {
                          try {
                              registrySuccess = await window.pywebview.api.set_auto_start(enabled);
                          } catch (err) {
                              console.error("Registry error:", err);
                          }
                      }

                      if (window.pywebview && window.pywebview.api) {
                          if (registrySuccess) {
                              onStatus(enabled ? "🚀 Auto-start enabled in Windows Registry." : "⏸️ Auto-start disabled.", "success");
                          } else {
                              onStatus("⚠️ Registry update failed. Try running as Administrator.", "error");
                          }
                      } else {
                          onStatus("ℹ️ Registry control is only active in the Desktop App.", "info");
                      }
                    }} 
                  />
                  <span className="toggle-slider"></span>
                </label>
              </div>

              <div className="form-group">
                <label>Default Output Directory (PDF Processing)</label>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <input type="text" value={draft.save_path || ''} onChange={(e) => setDraft({...draft, save_path: e.target.value})} placeholder="C:\\Users\\Documents\\DispatchOutput" />
                    <button 
                      type="button" 
                      className="secondary-btn" 
                      style={{ whiteSpace: 'nowrap', padding: '0 1rem' }}
                      onClick={async () => {
                        if (window.pywebview && window.pywebview.api) {
                          const folder = await window.pywebview.api.pick_folder();
                          if (folder) setDraft({...draft, save_path: folder});
                        } else {
                          onStatus("Native folder picker is only available in the Desktop App.", "info");
                        }
                      }}
                    >
                      📁 Browse
                    </button>
                </div>
              </div>

              <div className="form-group">
                <label>Primary Business Identity</label>
                <input type="text" value={draft.company_name || ''} onChange={(e) => setDraft({...draft, company_name: e.target.value})} />
              </div>

              <div style={{ marginTop: '2rem', borderTop: '1px solid var(--glass-border)', paddingTop: '1.5rem' }}>
                <h4 style={{ marginBottom: '1rem', color: 'var(--text-light)' }}>Dispatch Preferences</h4>
                
                <div className="toggle-row">
                  <div>
                    <p style={{ fontWeight: 500, color: 'var(--text-light)', marginBottom: '0.25rem' }}>Prompt to save unknown clients</p>
                    <p className="text-muted" style={{ fontSize: '0.8rem' }}>When dispatching to a client not in the Registry, ask if you'd like to save them.</p>
                  </div>
                  <label className="toggle-switch">
                    <input 
                      type="checkbox" 
                      checked={draft.prompt_save_unknown_clients !== false}
                      onChange={(e) => setDraft({...draft, prompt_save_unknown_clients: e.target.checked})}
                    />
                    <span className="toggle-slider"></span>
                  </label>
                </div>
              </div>

              <div style={{ marginTop: '2rem', borderTop: '1px solid var(--glass-border)', paddingTop: '1.5rem' }}>
                <h4 style={{ marginBottom: '1rem', color: 'var(--text-light)' }}>System Reliability</h4>
                
                <div className="form-group">
                  <label>Background Auto-Backup Interval</label>
                  <p className="text-muted" style={{ fontSize: '0.8rem', marginBottom: '0.5rem' }}>
                    How often should the system create an interval snapshot of your data?
                  </p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '0.75rem' }}>
                    {[{ label: 'Off', val: 0 }, { label: '15 min', val: 15 }, { label: '30 min', val: 30 }, { label: '1 hr', val: 60 }, { label: '6 hrs', val: 360 }, { label: '24 hrs', val: 1440 }].map(opt => (
                      <button
                        key={opt.val}
                        type="button"
                        onClick={() => setDraft({...draft, backup_interval_minutes: opt.val})}
                        style={{
                          padding: '0.3rem 0.75rem',
                          borderRadius: '16px',
                          fontSize: '0.8rem',
                          border: (draft.backup_interval_minutes ?? 60) === opt.val ? '1px solid var(--primary)' : '1px solid var(--glass-border)',
                          background: (draft.backup_interval_minutes ?? 60) === opt.val ? 'rgba(139,92,246,0.2)' : 'transparent',
                          color: (draft.backup_interval_minutes ?? 60) === opt.val ? 'var(--primary)' : 'var(--text-muted)',
                          cursor: 'pointer',
                          transition: 'all 0.2s ease'
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span className="text-muted" style={{ fontSize: '0.8rem' }}>or custom:</span>
                    <input 
                      type="number" 
                      min="0" 
                      step="1" 
                      style={{ width: '80px' }} 
                      value={draft.backup_interval_minutes ?? 60} 
                      onChange={(e) => setDraft({...draft, backup_interval_minutes: parseInt(e.target.value) || 0})} 
                    />
                    <span className="text-muted" style={{ fontSize: '0.8rem' }}>minutes</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* --- DATA MANAGEMENT TAB --- */}
          {activeSubTab === 'data' && (
            <DataManagementPanel onStatus={onStatus} onRefresh={onRefresh} />
          )}

        </section>
      </div>
    </div>
  );
}


// ============================================================
//  DATA MANAGEMENT PANEL (Self-contained sub-component)
// ============================================================

function DataManagementPanel({ onStatus, onRefresh }) {
  const [exportTables, setExportTables] = useState({ settings: true, clients: true, dispatch_history: true });
  const [importStrategy, setImportStrategy] = useState('overwrite');
  const [importFile, setImportFile] = useState(null);
  const [importing, setImporting] = useState(false);
  const [backups, setBackups] = useState([]);
  const [confirmRevert, setConfirmRevert] = useState(null);
  const [reverting, setReverting] = useState(false);
  const [lastExportPath, setLastExportPath] = useState('');

  useEffect(() => {
    fetchBackups();
  }, []);

  const fetchBackups = async () => {
    try {
      const res = await fetch(`${API_BASE}/database/backups`);
      const data = await res.json();
      setBackups(data);
    } catch (err) {
      console.error("Failed to fetch backups:", err);
    }
  };

  // --- EXPORT ---
  const handleExport = async () => {
    const selected = Object.entries(exportTables).filter(([_, v]) => v).map(([k]) => k);
    if (selected.length === 0) {
      onStatus('Please select at least one data category to export.', 'error');
      return;
    }
    onStatus('Preparing export...', 'loading');
    
    try {
      const res = await fetch(`${API_BASE}/database/export`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tables: selected.join(',') })
      });
      
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Export failed.');
      
      setLastExportPath(data.saved_path);
      onStatus(`Export saved to: ${data.saved_path.split(/[\\/]/).pop()}`, 'success');
    } catch (err) {
      onStatus(err.message || 'Export failed.', 'error');
    }
  };

  const handleOpenFolder = async (path) => {
    try {
      await fetch(`${API_BASE}/open-folder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path })
      });
    } catch (err) {
      console.error("Failed to open directory", err);
    }
  };

  // --- IMPORT ---
  const handleImport = async () => {
    if (!importFile) {
      onStatus('Please select a backup file first.', 'error');
      return;
    }
    setImporting(true);
    onStatus('Importing data...', 'loading');
    try {
      const formData = new FormData();
      formData.append('file', importFile);
      formData.append('strategy', importStrategy);
      
      const res = await fetch(`${API_BASE}/database/import`, {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      
      if (!res.ok) {
        throw new Error(data.detail || 'Import failed.');
      }
      
      const tablesSummary = Object.entries(data.details?.rows_imported || {})
        .map(([table, count]) => `${table}: ${count} rows`)
        .join(', ');
      onStatus(`Import successful! ${tablesSummary}`, 'success');
      setImportFile(null);
      onRefresh();
      fetchBackups();
    } catch (err) {
      onStatus(err.message || 'Import failed.', 'error');
    } finally {
      setImporting(false);
    }
  };

  // --- REVERT ---
  const handleRevert = async (backupType) => {
    setReverting(true);
    onStatus('Reverting database...', 'loading');
    try {
      const res = await fetch(`${API_BASE}/database/revert`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ backup_type: backupType }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Revert failed.');
      onStatus('Database reverted successfully!', 'success');
      setConfirmRevert(null);
      onRefresh();
      fetchBackups();
    } catch (err) {
      onStatus(err.message || 'Revert failed.', 'error');
    } finally {
      setReverting(false);
    }
  };

  const strategyLabels = {
    overwrite: { name: 'Overwrite', desc: 'Replace all existing data in the selected tables.', color: '#ef4444' },
    append_skip: { name: 'Append (Skip Duplicates)', desc: 'Add new records only. Existing records are left unchanged.', color: '#22c55e' },
    append_update: { name: 'Append (Update Existing)', desc: 'Add new records and update any existing records with matching IDs.', color: '#f59e0b' },
  };

  return (
    <div className="animate-fade-in">
      <h3 style={{ marginBottom: '0.5rem' }}>Data Management</h3>
      <p className="text-muted" style={{ fontSize: '0.8rem', marginBottom: '2rem' }}>Export, import, and restore your application data.</p>

      {/* --- EXPORT SECTION --- */}
      <div className="glass-panel" style={{ padding: '1.5rem', marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <h4 style={{ color: 'var(--primary)', marginBottom: '0.25rem' }}>📤 Export Data</h4>
            <p className="text-muted" style={{ fontSize: '0.8rem' }}>Download a JSON backup of your selected data.</p>
          </div>
          <button className="primary-btn" onClick={handleExport} style={{ whiteSpace: 'nowrap' }}>
            Export Selected
          </button>
        </div>
        <div style={{ display: 'flex', gap: '1.5rem', marginTop: '1rem' }}>
          {Object.entries({ settings: 'Settings', clients: 'Client Registry', dispatch_history: 'Dispatch History' }).map(([key, label]) => (
            <label key={key} className="dm-checkbox-label">
              <input 
                type="checkbox" 
                checked={exportTables[key]} 
                onChange={(e) => setExportTables({ ...exportTables, [key]: e.target.checked })} 
              />
              <span>{label}</span>
            </label>
          ))}
        </div>

        {lastExportPath && (
          <div className="animate-fade-in" style={{ marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid rgba(255,255,255,0.1)' }}>
             <button 
               className="secondary-btn" 
               style={{ width: '100%', fontSize: '0.8rem', padding: '0.6rem' }}
               onClick={() => handleOpenFolder(lastExportPath)}
             >
               📂 Show Backup in Explorer
             </button>
          </div>
        )}
      </div>

      {/* --- IMPORT SECTION --- */}
      <div className="glass-panel" style={{ padding: '1.5rem', marginBottom: '1.5rem' }}>
        <h4 style={{ color: 'var(--primary)', marginBottom: '0.25rem' }}>📥 Import Data</h4>
        <p className="text-muted" style={{ fontSize: '0.8rem', marginBottom: '1rem' }}>Restore data from a previously exported JSON backup file.</p>
        
        {/* File Picker */}
        <div className="dm-file-picker" style={{ marginBottom: '1rem' }}>
          <input
            type="file"
            accept=".json"
            id="import-file-input"
            style={{ display: 'none' }}
            onChange={(e) => setImportFile(e.target.files[0] || null)}
          />
          <label htmlFor="import-file-input" className="secondary-btn" style={{ cursor: 'pointer', display: 'inline-block' }}>
            Choose File
          </label>
          <span className="text-muted" style={{ marginLeft: '0.75rem', fontSize: '0.85rem' }}>
            {importFile ? importFile.name : 'No file selected'}
          </span>
        </div>

        {/* Strategy Selection */}
        <div style={{ marginBottom: '1rem' }}>
          <p style={{ fontSize: '0.85rem', fontWeight: 500, color: 'var(--text-light)', marginBottom: '0.75rem' }}>Import Strategy:</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {Object.entries(strategyLabels).map(([key, info]) => (
              <label key={key} className="dm-radio-label" style={{ borderColor: importStrategy === key ? info.color : 'transparent' }}>
                <input 
                  type="radio" 
                  name="import-strategy" 
                  value={key} 
                  checked={importStrategy === key} 
                  onChange={() => setImportStrategy(key)} 
                />
                <div>
                  <span style={{ fontWeight: 500, color: 'var(--text-light)' }}>{info.name}</span>
                  <span className="text-muted" style={{ fontSize: '0.75rem', display: 'block' }}>{info.desc}</span>
                </div>
              </label>
            ))}
          </div>
        </div>

        <button 
          className="primary-btn" 
          onClick={handleImport} 
          disabled={!importFile || importing}
          style={{ opacity: (!importFile || importing) ? 0.5 : 1 }}
        >
          {importing ? 'Importing...' : 'Execute Import'}
        </button>
      </div>

      {/* --- REVERT SECTION --- */}
      <div className="glass-panel" style={{ padding: '1.5rem' }}>
        <h4 style={{ color: 'var(--primary)', marginBottom: '0.25rem' }}>⏪ Revert Database</h4>
        <p className="text-muted" style={{ fontSize: '0.8rem', marginBottom: '1rem' }}>Restore your database to a previous state using an available backup.</p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {backups.map((backup) => (
            <div key={backup.type} className="dm-backup-card" style={{ opacity: backup.exists ? 1 : 0.45 }}>
              <div style={{ flex: 1 }}>
                <p style={{ fontWeight: 500, color: 'var(--text-light)', marginBottom: '0.25rem' }}>{backup.label}</p>
                <p className="text-muted" style={{ fontSize: '0.75rem' }}>
                  {backup.exists 
                    ? `${new Date(backup.timestamp).toLocaleString()} — ${backup.size_display}` 
                    : backup.size_display}
                </p>
              </div>
              {confirmRevert === backup.type ? (
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.75rem', color: '#ef4444', fontWeight: 500 }}>Are you sure?</span>
                  <button 
                    className="secondary-btn" 
                    style={{ fontSize: '0.75rem', padding: '0.3rem 0.6rem', background: '#ef4444', color: '#fff', border: 'none' }} 
                    onClick={() => handleRevert(backup.type)}
                    disabled={reverting}
                  >
                    {reverting ? '...' : 'Yes, Revert'}
                  </button>
                  <button 
                    className="secondary-btn" 
                    style={{ fontSize: '0.75rem', padding: '0.3rem 0.6rem' }} 
                    onClick={() => setConfirmRevert(null)}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button 
                  className="secondary-btn" 
                  style={{ fontSize: '0.75rem', padding: '0.3rem 0.8rem' }}
                  onClick={() => setConfirmRevert(backup.type)}
                  disabled={!backup.exists}
                >
                  Revert
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
