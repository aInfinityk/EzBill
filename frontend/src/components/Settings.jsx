// Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
import { useState, useEffect, useRef } from 'react';
import ConfirmDialog from './ConfirmDialog';

const API_BASE = '/api';

export default function Settings({ settings, onStatus, onRefresh }) {
  const [draft, setDraft] = useState(null);
  const [activeSubTab, setActiveSubTab] = useState('profiles'); // profiles, repository, preferences, data
  const [saving, setSaving] = useState(false);
  const [newlyAddedId, setNewlyAddedId] = useState(null);
  const [confirmAction, setConfirmAction] = useState(null); // null | { type: 'template' | 'sender', index, label }
  const [isDirty, setIsDirty] = useState(false);
  const isDirtyRef = useRef(false);

  const updateDraft = (updater) => {
    isDirtyRef.current = true;
    setIsDirty(true);
    setDraft(updater);
  };

  // Sync draft with settings from props; preserve unsaved Settings edits if Studio or Wishes keys patched externally
  useEffect(() => {
    if (!settings) return;
    if (!isDirtyRef.current) {
      setDraft(JSON.parse(JSON.stringify(settings)));
    } else {
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              studio_output_path: settings.studio_output_path,
              studio_enable_rename: settings.studio_enable_rename,
              studio_enable_highlight: settings.studio_enable_highlight,
              studio_highlight_color: settings.studio_highlight_color,
              wishes_enabled: settings.wishes_enabled,
              wishes_always_prompt_scheduled: settings.wishes_always_prompt_scheduled,
              wishes_send_hour: settings.wishes_send_hour,
              wishes_grace_days: settings.wishes_grace_days,
              wishes_batch_delay_seconds: settings.wishes_batch_delay_seconds,
              wishes_daily_cap: settings.wishes_daily_cap,
              wishes_include_cc_default: settings.wishes_include_cc_default,
            }
          : JSON.parse(JSON.stringify(settings))
      );
    }
  }, [settings]);

  const handleSave = async () => {
    if (!draft || saving) return;
    setSaving(true);
    try {
      onStatus('Synchronizing system configuration...', 'loading');
      const stripInternalFlags = (item) => {
        const copy = { ...item };
        delete copy._isNew;
        return copy;
      };
      const cleanedDraft = {
        ...draft,
        senders: (draft.senders || []).map(stripInternalFlags),
        master_bill_types: (draft.master_bill_types || []).map(stripInternalFlags),
      };
      const res = await fetch(`${API_BASE}/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cleanedDraft),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.status !== 'success') {
        throw new Error(data.detail || 'Failed to apply configuration.');
      }
      onStatus('System configuration applied successfully.', 'success');
      isDirtyRef.current = false;
      setIsDirty(false);
      onRefresh();
    } catch (err) {
      onStatus(err.message || 'Failed to apply configuration.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async (senderId) => {
    onStatus('Running connectivity diagnostics...', 'loading');
    try {
      const resp = await fetch(`${API_BASE}/test-connection`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sender_id: senderId }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.detail || 'Service unreachable');
      onStatus(`Diagnostics Passed: ${data.message}`, 'success');
    } catch (err) {
      onStatus(err.message, 'error');
    }
  };

  // Immutable draft update helpers
  const updateMasterTemplate = (index, field, value) => {
    updateDraft((prev) => ({
      ...prev,
      master_bill_types: prev.master_bill_types.map((tpl, i) =>
        i === index ? { ...tpl, [field]: value } : tpl
      ),
    }));
  };

  const addMasterTemplate = () => {
    const id = 'template_' + Date.now();
    setNewlyAddedId(id);
    updateDraft((prev) => ({
      ...prev,
      master_bill_types: [
        {
          id,
          name: 'New Service Profile',
          subject: 'Invoicing - {company}',
          body: 'Dear {name},',
        },
        ...prev.master_bill_types,
      ],
    }));
  };

  const removeMasterTemplate = (index) => {
    const tpl = draft?.master_bill_types?.[index];
    setConfirmAction({
      type: 'template',
      index,
      label: tpl?.name || 'this template',
    });
  };

  const updateSender = (index, field, value) => {
    updateDraft((prev) => ({
      ...prev,
      senders: prev.senders.map((s, i) => (i === index ? { ...s, [field]: value } : s)),
    }));
  };

  const addSender = () => {
    const id = 'sender_' + Date.now();
    setNewlyAddedId(id);
    updateDraft((prev) => ({
      ...prev,
      senders: [
        {
          id,
          email: '',
          app_password: '',
          company_name: '',
          assigned_template_ids: [],
        },
        ...prev.senders,
      ],
    }));
  };

  const removeSender = (index) => {
    const sender = draft?.senders?.[index];
    setConfirmAction({
      type: 'sender',
      index,
      label: sender?.company_name || sender?.email || 'this sender profile',
    });
  };

  const handleConfirmRemoval = () => {
    if (!confirmAction) return;
    if (confirmAction.type === 'template') {
      const idx = confirmAction.index;
      updateDraft((prev) => {
        const removedId = prev.master_bill_types[idx]?.id;
        return {
          ...prev,
          master_bill_types: prev.master_bill_types.filter((_, i) => i !== idx),
          senders: removedId
            ? prev.senders.map((s) => ({
                ...s,
                assigned_template_ids: (s.assigned_template_ids || []).filter(
                  (id) => id !== removedId
                ),
              }))
            : prev.senders,
        };
      });
    } else if (confirmAction.type === 'sender') {
      const idx = confirmAction.index;
      updateDraft((prev) => ({
        ...prev,
        senders: prev.senders.filter((_, i) => i !== idx),
      }));
    }
    setConfirmAction(null);
  };

  const assignTemplate = (senderIndex, templateId) => {
    updateDraft((prev) => ({
      ...prev,
      senders: prev.senders.map((s, i) => {
        if (i !== senderIndex) return s;
        const ids = s.assigned_template_ids || [];
        if (ids.includes(templateId)) return s;
        return { ...s, assigned_template_ids: [...ids, templateId] };
      }),
    }));
  };

  const unassignTemplate = (senderIndex, templateId) => {
    updateDraft((prev) => ({
      ...prev,
      senders: prev.senders.map((s, i) =>
        i === senderIndex
          ? {
              ...s,
              assigned_template_ids: (s.assigned_template_ids || []).filter(
                (id) => id !== templateId
              ),
            }
          : s
      ),
    }));
  };

  if (!draft) return <div className="animate-fade-in text-muted">Retrieving system states...</div>;

  return (
    <div className="animate-fade-in">
      <div className="page-header">
        <h1 className="page-title">System Settings</h1>
        <p className="page-subtitle">Configure your service profiles, templates, and global preferences.</p>
      </div>

      <div className="settings-layout">
        <nav className="settings-nav" aria-label="Settings sections">
          <div className="sticky-actions" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '0.4rem' }}>
            <button
              type="button"
              className={`save-state-btn ${isDirty ? 'is-dirty' : 'is-clean'}`}
              onClick={handleSave}
              disabled={saving || !isDirty}
              style={{ width: '100%' }}
            >
              {saving ? (
                'Applying...'
              ) : isDirty ? (
                <>
                  <span className="dirty-dot" aria-hidden="true" />
                  Apply Changes
                </>
              ) : (
                '✓ All Saved'
              )}
            </button>
            {isDirty && !saving && (
              <span className="dirty-status-hint" style={{ justifyContent: 'center' }}>
                Unsaved changes pending
              </span>
            )}
          </div>

          <button
            type="button"
            className={`settings-nav-item ${activeSubTab === 'profiles' ? 'active' : ''}`}
            onClick={() => setActiveSubTab('profiles')}
          >
            👤 Sender Profiles
          </button>
          <button
            type="button"
            className={`settings-nav-item ${activeSubTab === 'repository' ? 'active' : ''}`}
            onClick={() => setActiveSubTab('repository')}
          >
            📚 Template Repository
          </button>
          <button
            type="button"
            className={`settings-nav-item ${activeSubTab === 'preferences' ? 'active' : ''}`}
            onClick={() => setActiveSubTab('preferences')}
          >
            ⚙️ App Preferences
          </button>
          <button
            type="button"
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
                <button type="button" className="secondary-btn" style={{ fontSize: '0.8rem' }} onClick={addSender}>
                  + New Profile
                </button>
              </div>

              {draft.senders.map((sender, sIdx) => (
                <div key={sender.id} className="glass-panel mb-2" style={{ padding: '1.5rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div>
                      <h4 style={{ color: 'var(--primary)', marginBottom: '0.25rem' }}>
                        {sender.company_name || 'Unidentified Entity'}
                      </h4>
                      <p className="text-muted" style={{ fontSize: '0.8rem' }}>
                        {sender.email || 'No email configured'}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Delete sender ${sender.company_name || sender.email || ''}`}
                      onClick={() => removeSender(sIdx)}
                    >
                      ❌
                    </button>
                  </div>

                  <div className="grid-2 mt-2">
                    <div className="form-group">
                      <label>Display Name</label>
                      <input
                        type="text"
                        autoFocus={newlyAddedId === sender.id}
                        value={sender.company_name || ''}
                        onChange={(e) => updateSender(sIdx, 'company_name', e.target.value)}
                        onFocus={() => {
                          if (newlyAddedId === sender.id) setNewlyAddedId(null);
                        }}
                      />
                    </div>
                    <div className="form-group">
                      <label>SMTP Email Address</label>
                      <input
                        type="email"
                        value={sender.email}
                        onChange={(e) => updateSender(sIdx, 'email', e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="form-group">
                    <label>Secure App Password</label>
                    <input
                      type="password"
                      value={sender.app_password}
                      onChange={(e) => updateSender(sIdx, 'app_password', e.target.value)}
                    />
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <button
                      type="button"
                      className="secondary-btn"
                      style={{ fontSize: '0.75rem', padding: '0.4rem 0.8rem' }}
                      onClick={() => handleTestConnection(sender.id)}
                    >
                      Run Diagnostics
                    </button>
                  </div>

                  <div className="settings-pkg-section">
                    <h5 className="mb-2" style={{ fontSize: '0.9rem' }}>📦 Assigned Service Packages</h5>
                    <div style={{ display: 'flex', gap: '1rem' }}>
                      <div style={{ flex: 1 }}>
                        <p className="text-muted mb-1" style={{ fontSize: '0.7rem' }}>Available in Repository</p>
                        <div className="settings-pkg-box">
                          {draft.master_bill_types
                            .filter((bt) => !sender.assigned_template_ids.includes(bt.id))
                            .map((bt) => (
                              <div key={bt.id} className="settings-pkg-row">
                                <span style={{ fontSize: '0.75rem' }}>{bt.name}</span>
                                <button
                                  type="button"
                                  className="icon-btn"
                                  style={{ color: 'var(--primary)' }}
                                  aria-label={`Assign ${bt.name}`}
                                  onClick={() => assignTemplate(sIdx, bt.id)}
                                >
                                  ➕
                                </button>
                              </div>
                            ))}
                        </div>
                      </div>
                      <div style={{ flex: 1 }}>
                        <p className="text-muted mb-1" style={{ fontSize: '0.7rem' }}>Currently Active</p>
                        <div className="settings-pkg-box settings-pkg-box--active">
                          {draft.master_bill_types
                            .filter((bt) => sender.assigned_template_ids.includes(bt.id))
                            .map((bt) => (
                              <div key={bt.id} className="settings-pkg-row">
                                <span style={{ fontSize: '0.75rem' }}>{bt.name}</span>
                                <button
                                  type="button"
                                  className="icon-btn status-text-danger"
                                  aria-label={`Unassign ${bt.name}`}
                                  onClick={() => unassignTemplate(sIdx, bt.id)}
                                >
                                  ➖
                                </button>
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
                  <p className="text-muted" style={{ fontSize: '0.8rem' }}>
                    Centralized storage for all email communication formats.
                  </p>
                </div>
                <button type="button" className="secondary-btn" onClick={addMasterTemplate}>
                  + New Recipe
                </button>
              </div>

              <div className="grid-2">
                {draft.master_bill_types.map((template, idx) => (
                  <div key={template.id} className="glass-panel settings-template-card">
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ position: 'absolute', top: '0.5rem', right: '0.5rem' }}
                      aria-label={`Remove template ${template.name || ''}`}
                      onClick={() => removeMasterTemplate(idx)}
                    >
                      ❌
                    </button>
                    <div className="form-group">
                      <label style={{ fontSize: '0.7rem' }}>Package Identifier</label>
                      <input
                        type="text"
                        autoFocus={newlyAddedId === template.id}
                        style={{ padding: '0.4rem' }}
                        value={template.name || ''}
                        onChange={(e) => updateMasterTemplate(idx, 'name', e.target.value)}
                        onFocus={() => {
                          if (newlyAddedId === template.id) setNewlyAddedId(null);
                        }}
                      />
                    </div>
                    <div className="form-group">
                      <label style={{ fontSize: '0.7rem' }}>Subject Header (Supports placeholders)</label>
                      <input
                        type="text"
                        style={{ padding: '0.4rem' }}
                        value={template.subject}
                        onChange={(e) => updateMasterTemplate(idx, 'subject', e.target.value)}
                      />
                    </div>
                    <div className="form-group">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                        <span style={{ fontSize: '0.7rem', fontWeight: 500, color: 'var(--text-muted)' }}>
                          Email Content
                        </span>
                        <div style={{ display: 'flex', gap: '0.4rem', pointerEvents: 'none' }}>
                          <button
                            type="button"
                            className="token-chip-btn"
                            title="Insert Client Name"
                            onClick={(e) => {
                              e.stopPropagation();
                              updateMasterTemplate(idx, 'body', template.body + '{name}');
                            }}
                          >
                            +{'{name}'}
                          </button>
                          <button
                            type="button"
                            className="token-chip-btn"
                            title="Insert My Company"
                            onClick={(e) => {
                              e.stopPropagation();
                              updateMasterTemplate(idx, 'body', template.body + '{company}');
                            }}
                          >
                            +{'{company}'}
                          </button>
                        </div>
                      </div>
                      <textarea
                        rows="6"
                        style={{ padding: '0.4rem', fontSize: '0.85rem', lineHeight: '1.5' }}
                        value={template.body}
                        onChange={(e) => updateMasterTemplate(idx, 'body', e.target.value)}
                        placeholder="Dear {name}, please find attached..."
                      />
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
              <p className="text-muted mb-2" style={{ fontSize: '0.8rem' }}>
                System-wide settings that affect all accounts.
              </p>

              <div className="toggle-row">
                <div>
                  <p style={{ fontWeight: 500, color: 'var(--text-light)', marginBottom: '0.25rem' }}>
                    Launch on Startup
                  </p>
                  <p className="text-muted" style={{ fontSize: '0.8rem' }}>
                    Automatically start EzBill when Windows boots.
                  </p>
                </div>
                <label className="toggle-switch">
                  <input
                    type="checkbox"
                    checked={draft.auto_start || false}
                    onChange={async (e) => {
                      const enabled = e.target.checked;
                      const minimized = draft.auto_start_minimized !== false;
                      updateDraft((prev) => ({ ...prev, auto_start: enabled }));

                      let registrySuccess = false;
                      if (window.pywebview && window.pywebview.api) {
                        try {
                          registrySuccess = await window.pywebview.api.set_auto_start(enabled, minimized);
                        } catch (err) {
                          console.error('Registry error:', err);
                        }
                      }

                      if (window.pywebview && window.pywebview.api) {
                        if (registrySuccess) {
                          onStatus(
                            enabled ? '🚀 Auto-start enabled in Windows Registry.' : '⏸️ Auto-start disabled.',
                            'success'
                          );
                        } else {
                          onStatus('⚠️ Registry update failed. Try running as Administrator.', 'error');
                        }
                      } else {
                        onStatus('ℹ️ Registry control is only active in the Desktop App.', 'info');
                      }
                    }}
                  />
                  <span className="toggle-slider" />
                </label>
              </div>

              <div className="toggle-row">
                <div>
                  <p style={{ fontWeight: 500, color: 'var(--text-light)', marginBottom: '0.25rem' }}>
                    Start minimized to system tray
                  </p>
                  <p className="text-muted" style={{ fontSize: '0.8rem' }}>
                    Launch silently in the background on Windows boot so scheduled wishes run without flashing a window.
                  </p>
                </div>
                <label className="toggle-switch">
                  <input
                    type="checkbox"
                    checked={draft.auto_start_minimized !== false}
                    onChange={async (e) => {
                      const minimized = e.target.checked;
                      updateDraft((prev) => ({ ...prev, auto_start_minimized: minimized }));

                      if (draft.auto_start && window.pywebview && window.pywebview.api) {
                        try {
                          const ok = await window.pywebview.api.set_auto_start(true, minimized);
                          if (ok) {
                            onStatus(
                              minimized
                                ? '🚀 Auto-start updated to launch minimized in system tray.'
                                : '🖥️ Auto-start updated to open dashboard window on boot.',
                              'success'
                            );
                          } else {
                            onStatus('⚠️ Registry update failed. Try running as Administrator.', 'error');
                          }
                        } catch (err) {
                          console.error('Registry error:', err);
                          onStatus('⚠️ Registry update failed. Try running as Administrator.', 'error');
                        }
                      }
                    }}
                  />
                  <span className="toggle-slider" />
                </label>
              </div>

              <div className="form-group">
                <label>Default Output Directory (PDF Processing)</label>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <input
                    type="text"
                    value={draft.save_path || ''}
                    onChange={(e) => updateDraft((prev) => ({ ...prev, save_path: e.target.value }))}
                    placeholder="C:\Users\Documents\DispatchOutput"
                  />
                  <button
                    type="button"
                    className="secondary-btn"
                    style={{ whiteSpace: 'nowrap', padding: '0 1rem' }}
                    onClick={async () => {
                      if (window.pywebview && window.pywebview.api) {
                        const folder = await window.pywebview.api.pick_folder();
                        if (folder) updateDraft((prev) => ({ ...prev, save_path: folder }));
                      } else {
                        onStatus('Native folder picker is only available in the Desktop App.', 'info');
                      }
                    }}
                  >
                    📁 Browse
                  </button>
                </div>
              </div>

              <div className="form-group">
                <label>Primary Business Identity</label>
                <input
                  type="text"
                  value={draft.company_name || ''}
                  onChange={(e) => updateDraft((prev) => ({ ...prev, company_name: e.target.value }))}
                />
              </div>

              <div className="settings-section-divider">
                <h4 style={{ marginBottom: '1rem', color: 'var(--text-light)' }}>Dispatch Preferences</h4>

                <div className="toggle-row">
                  <div>
                    <p style={{ fontWeight: 500, color: 'var(--text-light)', marginBottom: '0.25rem' }}>
                      Prompt to save unknown clients
                    </p>
                    <p className="text-muted" style={{ fontSize: '0.8rem' }}>
                      When dispatching to a client not in the Registry, ask if you'd like to save them.
                    </p>
                  </div>
                  <label className="toggle-switch">
                    <input
                      type="checkbox"
                      checked={draft.prompt_save_unknown_clients !== false}
                      onChange={(e) =>
                        updateDraft((prev) => ({ ...prev, prompt_save_unknown_clients: e.target.checked }))
                      }
                    />
                    <span className="toggle-slider" />
                  </label>
                </div>
              </div>

              <div className="settings-section-divider">
                <h4 style={{ marginBottom: '1rem', color: 'var(--text-light)' }}>System Reliability</h4>

                <div className="form-group">
                  <label>Background Auto-Backup Interval</label>
                  <p className="text-muted" style={{ fontSize: '0.8rem', marginBottom: '0.5rem' }}>
                    How often should the system create an interval snapshot of your data?
                  </p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '0.75rem' }}>
                    {[
                      { label: 'Off', val: 0 },
                      { label: '15 min', val: 15 },
                      { label: '30 min', val: 30 },
                      { label: '1 hr', val: 60 },
                      { label: '6 hrs', val: 360 },
                      { label: '24 hrs', val: 1440 },
                    ].map((opt) => {
                      const active = (draft.backup_interval_minutes ?? 60) === opt.val;
                      return (
                        <button
                          key={opt.val}
                          type="button"
                          className={`interval-pill-btn ${active ? 'active' : ''}`}
                          onClick={() =>
                            updateDraft((prev) => ({ ...prev, backup_interval_minutes: opt.val }))
                          }
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span className="text-muted" style={{ fontSize: '0.8rem' }}>or custom:</span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      style={{ width: '80px' }}
                      value={draft.backup_interval_minutes ?? 60}
                      onChange={(e) =>
                        updateDraft((prev) => ({
                          ...prev,
                          backup_interval_minutes: Math.max(0, parseInt(e.target.value, 10) || 0),
                        }))
                      }
                    />
                    <span className="text-muted" style={{ fontSize: '0.8rem' }}>minutes</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* --- DATA MANAGEMENT TAB --- */}
          {activeSubTab === 'data' && (
            <DataManagementPanel
              onStatus={onStatus}
              onRefresh={() => {
                isDirtyRef.current = false;
                setIsDirty(false);
                onRefresh();
              }}
            />
          )}
        </section>
      </div>

      <ConfirmDialog
        isOpen={Boolean(confirmAction)}
        icon="⚠️"
        title={
          confirmAction?.type === 'sender'
            ? 'Delete Sender Profile?'
            : 'Remove Email Template?'
        }
        message={
          confirmAction?.type === 'sender' ? (
            <>
              Are you sure you want to delete <strong>{confirmAction.label}</strong>? This will also remove its associated dispatch settings.
            </>
          ) : confirmAction ? (
            <>
              Are you sure you want to permanently remove <strong>{confirmAction.label}</strong>? This action cannot be undone.
            </>
          ) : (
            ''
          )
        }
        confirmLabel="Yes, Remove"
        cancelLabel="Cancel"
        variant="danger"
        onConfirm={handleConfirmRemoval}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}

// ============================================================
//  DATA MANAGEMENT PANEL (Self-contained sub-component)
// ============================================================

function DataManagementPanel({ onStatus, onRefresh }) {
  const [exportTables, setExportTables] = useState({
    settings: true,
    clients: true,
    dispatch_history: true,
    wish_templates: true,
    wish_campaigns: true,
    wish_milestone_rules: true,
    wish_logs: true,
  });
  const [importStrategy, setImportStrategy] = useState('overwrite');
  const [importFile, setImportFile] = useState(null);
  const [importing, setImporting] = useState(false);
  const [backups, setBackups] = useState([]);
  const [confirmRevert, setConfirmRevert] = useState(null);
  const [reverting, setReverting] = useState(false);
  const [lastExportPath, setLastExportPath] = useState('');
  const importInputRef = useRef(null);

  const fetchBackups = async () => {
    try {
      const res = await fetch(`${API_BASE}/database/backups`);
      if (!res.ok) return;
      const data = await res.json();
      setBackups(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to fetch backups:', err);
    }
  };

  useEffect(() => {
    fetchBackups();
  }, []);

  const handleExport = async () => {
    const selected = Object.entries(exportTables)
      .filter(([, v]) => v)
      .map(([k]) => k);
    if (selected.length === 0) {
      onStatus('Please select at least one data category to export.', 'error');
      return;
    }
    onStatus('Preparing export...', 'loading');

    try {
      const res = await fetch(`${API_BASE}/database/export`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tables: selected.join(',') }),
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
      const res = await fetch(`${API_BASE}/open-folder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        onStatus(data.detail || 'Failed to open directory.', 'error');
      }
    } catch (err) {
      console.error('Failed to open directory', err);
      onStatus('Failed to open directory.', 'error');
    }
  };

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
      if (importInputRef.current) importInputRef.current.value = '';
      onRefresh();
      fetchBackups();
    } catch (err) {
      onStatus(err.message || 'Import failed.', 'error');
    } finally {
      setImporting(false);
    }
  };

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
    overwrite: {
      name: 'Overwrite',
      desc: 'Replace all existing data in the selected tables.',
      color: 'var(--status-danger)',
    },
    append_skip: {
      name: 'Append (Skip Duplicates)',
      desc: 'Add new records only. Existing records are left unchanged.',
      color: 'var(--status-success)',
    },
    append_update: {
      name: 'Append (Update Existing)',
      desc: 'Add new records and update any existing records with matching IDs.',
      color: 'var(--status-warning)',
    },
  };

  return (
    <div className="animate-fade-in">
      <h3 style={{ marginBottom: '0.5rem' }}>Data Management</h3>
      <p className="text-muted" style={{ fontSize: '0.8rem', marginBottom: '2rem' }}>
        Export, import, and restore your application data.
      </p>

      {/* --- EXPORT SECTION --- */}
      <div className="glass-panel" style={{ padding: '1.5rem', marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <h4 style={{ color: 'var(--primary)', marginBottom: '0.25rem' }}>📤 Export Data</h4>
            <p className="text-muted" style={{ fontSize: '0.8rem' }}>
              Download a JSON backup of your selected data.
            </p>
          </div>
          <button
            type="button"
            className="primary-btn"
            onClick={handleExport}
            style={{ whiteSpace: 'nowrap', width: 'auto' }}
          >
            Export Selected
          </button>
        </div>
        <div style={{ display: 'flex', gap: '1.5rem', marginTop: '1rem', flexWrap: 'wrap' }}>
          {Object.entries({
            settings: 'Settings',
            clients: 'Client Registry',
            dispatch_history: 'Dispatch History',
            wish_templates: 'Wish Templates',
            wish_campaigns: 'Wish Campaigns',
            wish_milestone_rules: 'Milestone Rules',
            wish_logs: 'Wish Logs',
          }).map(([key, label]) => (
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
          <div className="animate-fade-in settings-section-divider" style={{ marginTop: '1.25rem', paddingTop: '1rem' }}>
            <button
              type="button"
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
        <p className="text-muted" style={{ fontSize: '0.8rem', marginBottom: '1rem' }}>
          Restore data from a previously exported JSON backup file.
        </p>

        <div className="dm-file-picker" style={{ marginBottom: '1rem' }}>
          <input
            ref={importInputRef}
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

        <div style={{ marginBottom: '1rem' }}>
          <p style={{ fontSize: '0.85rem', fontWeight: 500, color: 'var(--text-light)', marginBottom: '0.75rem' }}>
            Import Strategy:
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {Object.entries(strategyLabels).map(([key, info]) => (
              <label
                key={key}
                className="dm-radio-label"
                style={{ borderColor: importStrategy === key ? info.color : 'var(--border-subtle)' }}
              >
                <input
                  type="radio"
                  name="import-strategy"
                  value={key}
                  checked={importStrategy === key}
                  onChange={() => setImportStrategy(key)}
                />
                <div>
                  <span style={{ fontWeight: 500, color: 'var(--text-light)' }}>{info.name}</span>
                  <span className="text-muted" style={{ fontSize: '0.75rem', display: 'block' }}>
                    {info.desc}
                  </span>
                </div>
              </label>
            ))}
          </div>
        </div>

        <button
          type="button"
          className="primary-btn"
          onClick={handleImport}
          disabled={!importFile || importing}
        >
          {importing ? 'Importing...' : 'Execute Import'}
        </button>
      </div>

      {/* --- REVERT SECTION --- */}
      <div className="glass-panel" style={{ padding: '1.5rem' }}>
        <h4 style={{ color: 'var(--primary)', marginBottom: '0.25rem' }}>⏪ Revert Database</h4>
        <p className="text-muted" style={{ fontSize: '0.8rem', marginBottom: '1rem' }}>
          Restore your database to a previous state using an available backup.
        </p>

        <div className="dm-card-list">
          {backups.map((backup) => (
            <div key={backup.type} className="dm-backup-card" style={{ opacity: backup.exists ? 1 : 0.45 }}>
              <div style={{ flex: 1 }}>
                <p style={{ fontWeight: 500, color: 'var(--text-light)', marginBottom: '0.25rem' }}>
                  {backup.label}
                </p>
                <p className="text-muted" style={{ fontSize: '0.75rem' }}>
                  {backup.exists
                    ? `${new Date(backup.timestamp).toLocaleString()} — ${backup.size_display}`
                    : backup.size_display}
                </p>
              </div>
              {confirmRevert === backup.type ? (
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                  <span className="status-text-danger" style={{ fontSize: '0.75rem', fontWeight: 600 }}>
                    Are you sure?
                  </span>
                  <button
                    type="button"
                    className="danger-btn"
                    style={{ fontSize: '0.75rem', padding: '0.3rem 0.65rem', width: 'auto' }}
                    onClick={() => handleRevert(backup.type)}
                    disabled={reverting}
                  >
                    {reverting ? '...' : 'Yes, Revert'}
                  </button>
                  <button
                    type="button"
                    className="secondary-btn"
                    style={{ fontSize: '0.75rem', padding: '0.3rem 0.6rem' }}
                    onClick={() => setConfirmRevert(null)}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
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
