// Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
import { useMemo, useRef, useState } from 'react';

const API_BASE = '/api';
const PLACEHOLDER_TOKENS = ['{name}', '{company}', '{group}', '{occasion}', '{year}'];

export default function DueQuickSendPanel({
  settings,
  dueItems,
  templates,
  clients,
  distinctGroups,
  groupCounts,
  runningTaskId,
  onStatus,
  onPreviewPayload,
  onSendNow,
  onMutated,
}) {
  const senders = useMemo(() => settings?.senders || [], [settings]);
  const [senderId, setSenderId] = useState('');
  const [targetMode, setTargetMode] = useState('all');
  const [selectedGroups, setSelectedGroups] = useState([]);
  const [selectedClientIds, setSelectedClientIds] = useState([]);
  const [clientSearch, setClientSearch] = useState('');
  const [includeCcOverride, setIncludeCcOverride] = useState(null);
  const [templateId, setTemplateId] = useState('');
  const [occasion, setOccasion] = useState('');
  const [customSubject, setCustomSubject] = useState('');
  const [customBody, setCustomBody] = useState('');
  const [attachmentPath, setAttachmentPath] = useState('');
  const [attachmentName, setAttachmentName] = useState('');
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [snoozingKey, setSnoozingKey] = useState('');

  const subjectInputRef = useRef(null);
  const bodyTextareaRef = useRef(null);
  const focusedFieldRef = useRef('body');
  const fileInputRef = useRef(null);

  const effectiveSenderId = useMemo(() => {
    if (senderId && senders.some((s) => s.id === senderId)) return senderId;
    return senders[0]?.id || '';
  }, [senderId, senders]);

  const includeCc =
    includeCcOverride !== null
      ? includeCcOverride
      : Boolean(settings?.wishes_include_cc_default);

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter(
      (c) =>
        (c.name || '').toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q) ||
        (c.group_of || '').toLowerCase().includes(q)
    );
  }, [clients, clientSearch]);

  const selectedGroupSet = useMemo(() => new Set(selectedGroups), [selectedGroups]);
  const selectedClientSet = useMemo(() => new Set(selectedClientIds), [selectedClientIds]);

  const handleSnooze = async (item) => {
    if (snoozingKey) return;
    setSnoozingKey(item.key);
    try {
      const res = await fetch(`${API_BASE}/wishes/due/snooze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source_type: item.source_type,
          source_id: item.source_id,
          days: 1,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || `Failed to snooze (HTTP ${res.status})`);
      }
      onStatus?.(`Snoozed "${item.title}" for 1 day (until ${data.snoozed_until}).`, 'success');
      await onMutated?.();
    } catch (err) {
      onStatus?.(err.message || 'Failed to snooze item.', 'error');
    } finally {
      setSnoozingKey('');
    }
  };

  const handleTemplateSelect = (nextId) => {
    setTemplateId(nextId);
    if (!nextId) return;
    const tpl = templates.find((t) => t.id === nextId);
    if (!tpl) return;
    setCustomSubject(tpl.subject || '');
    setCustomBody(tpl.body || '');
    setAttachmentPath(tpl.attachment_path || '');
    setAttachmentName(tpl.attachment_name || '');
    if (!occasion.trim()) {
      setOccasion(tpl.name || '');
    }
  };

  const insertToken = (token) => {
    const targetField = focusedFieldRef.current === 'subject' ? 'subject' : 'body';
    const el = targetField === 'subject' ? subjectInputRef.current : bodyTextareaRef.current;
    const currentVal = targetField === 'subject' ? customSubject : customBody;
    const setter = targetField === 'subject' ? setCustomSubject : setCustomBody;

    if (el && typeof el.selectionStart === 'number') {
      const start = el.selectionStart;
      const end = el.selectionEnd ?? start;
      const nextVal = currentVal.slice(0, start) + token + currentVal.slice(end);
      setter(nextVal);
      requestAnimationFrame(() => {
        el.focus();
        const cursor = start + token.length;
        el.setSelectionRange(cursor, cursor);
      });
    } else {
      setter(`${currentVal}${token}`);
    }
  };

  const handleAttachmentUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingAttachment(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch(`${API_BASE}/wishes/attachments`, {
        method: 'POST',
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || `Attachment upload failed (HTTP ${res.status})`);
      }
      setAttachmentPath(data.attachment_path || '');
      setAttachmentName(data.attachment_name || file.name);
      onStatus?.(`Uploaded attachment: ${data.attachment_name || file.name}`, 'success');
    } catch (err) {
      onStatus?.(err.message || 'Failed to upload attachment.', 'error');
    } finally {
      setUploadingAttachment(false);
    }
  };

  const buildQuickPayload = () => ({
    source_type: 'quick',
    source_id: '',
    title: occasion.trim() || 'Quick Wish',
    occasion: occasion.trim() || 'Greetings',
    template_id: templateId,
    sender_id: effectiveSenderId,
    target_mode: targetMode,
    target_groups: targetMode === 'groups' ? selectedGroups : [],
    target_client_ids: targetMode === 'clients' ? selectedClientIds : [],
    include_cc: includeCc,
    custom_subject: customSubject,
    custom_body: customBody,
    attachment_path: attachmentPath,
    attachment_name: attachmentName,
  });

  const validateQuickComposer = () => {
    if (!effectiveSenderId) {
      onStatus?.('Please configure and select a sender profile first.', 'error');
      return false;
    }
    if (targetMode === 'groups' && selectedGroups.length === 0) {
      onStatus?.('Select at least one client group.', 'error');
      return false;
    }
    if (targetMode === 'clients' && selectedClientIds.length === 0) {
      onStatus?.('Select at least one client.', 'error');
      return false;
    }
    const tpl = templates.find((t) => t.id === templateId);
    const effectiveBody = customBody || tpl?.body || '';
    if (!effectiveBody.trim()) {
      onStatus?.('Please enter a message body or pick a template.', 'error');
      return false;
    }
    return true;
  };

  const toggleGroup = (groupName) => {
    setSelectedGroups((prev) =>
      prev.includes(groupName) ? prev.filter((g) => g !== groupName) : [...prev, groupName]
    );
  };

  const toggleClient = (clientId) => {
    setSelectedClientIds((prev) =>
      prev.includes(clientId) ? prev.filter((id) => id !== clientId) : [...prev, clientId]
    );
  };

  const buildDuePayload = (item) => ({
    source_type: item.source_type,
    source_id: item.source_id,
    occasion_type: item.occasion_type,
    title: item.title,
    occasion: item.occasion,
    template_id: item.template_id,
    sender_id: item.sender_id,
    target_mode: item.target_mode,
    target_groups: item.target_groups || [],
    target_client_ids: item.target_client_ids || [],
    include_cc: item.include_cc,
    custom_subject: item.custom_subject || '',
    custom_body: item.custom_body || '',
    attachment_path: item.attachment_path || '',
    attachment_name: item.attachment_name || '',
  });

  return (
    <div className="animate-fade-in">
      {/* DUE ITEMS QUEUE */}
      <div className="glass-panel no-pop mb-2" style={{ padding: '1.5rem' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '1rem',
            marginBottom: '1rem',
            flexWrap: 'wrap',
          }}
        >
          <div>
            <h3 style={{ marginBottom: '0.25rem' }}>Due Wishes &amp; Milestones Queue</h3>
            <p className="text-muted" style={{ fontSize: '0.82rem' }}>
              Review scheduled campaigns and personal milestones due today or within your grace window.
            </p>
          </div>
          <span className={`stat-chip ${dueItems.length > 0 ? 'accent' : ''}`}>
            {dueItems.length} Due Item{dueItems.length === 1 ? '' : 's'}
          </span>
        </div>

        {settings?.wishes_enabled === false && (
          <div
            className="wishes-due-banner"
            style={{
              borderColor: 'var(--status-warning-border)',
              background: 'var(--status-warning-bg)',
              marginBottom: '1rem',
            }}
          >
            <span className="status-text-warning" style={{ fontSize: '0.84rem', fontWeight: 600 }}>
              ⚠️ Wishes automation is currently paused in Logs &amp; Preferences. Enable it to evaluate due items.
            </span>
          </div>
        )}

        {dueItems.length === 0 ? (
          <div className="wishes-preview-box" style={{ textAlign: 'center', padding: '1.75rem' }}>
            <p className="text-muted" style={{ fontSize: '0.9rem' }}>
              ✨ All caught up! No scheduled campaigns or client milestones are currently due.
            </p>
          </div>
        ) : (
          <div className="wishes-card-grid">
            {dueItems.map((item) => {
              const isOverdue = Number(item.days_overdue || 0) > 0;
              const pastGrace = isOverdue && !item.within_grace;
              const isAuto = item.delivery_mode === 'auto';
              return (
                <div key={item.key} className="wishes-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                    <div>
                      <h4 style={{ fontSize: '1rem', marginBottom: '0.2rem' }}>{item.title}</h4>
                      <p className="text-muted" style={{ fontSize: '0.8rem' }}>
                        {item.occasion} • {item.source_type === 'milestone' ? 'Personal Milestone' : 'Scheduled Campaign'}
                      </p>
                    </div>
                    <span
                      className={`wishes-mode-badge ${
                        isAuto ? 'wishes-mode-badge--auto' : 'wishes-mode-badge--prompt'
                      }`}
                    >
                      {isAuto ? 'Auto' : 'Prompt'}
                    </span>
                  </div>

                  <div className="wishes-chip-row" style={{ marginTop: '0.75rem', marginBottom: '0.75rem' }}>
                    <span className="stat-chip">📅 {item.scheduled_date}</span>
                    <span className="stat-chip accent">✉️ {item.eligible_count} eligible</span>
                    {isOverdue && (
                      <span className={`stat-chip ${pastGrace ? 'status-badge--danger' : ''}`}>
                        ⏰ {item.days_overdue}d overdue
                      </span>
                    )}
                  </div>

                  {pastGrace && (
                    <p className="status-text-danger" style={{ fontSize: '0.76rem', fontWeight: 600, marginBottom: '0.65rem' }}>
                      ⚠️ Outside grace window ({settings?.wishes_grace_days ?? 1}d) — manual send required.
                    </p>
                  )}

                  {!item.sender_id && (
                    <p className="status-text-warning" style={{ fontSize: '0.76rem', marginBottom: '0.65rem' }}>
                      ⚠️ No sender profile assigned yet.
                    </p>
                  )}

                  <div className="text-muted" style={{ fontSize: '0.76rem', marginBottom: '0.85rem' }}>
                    Sender: {item.sender_email || 'Unassigned'}
                  </div>

                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: 'auto' }}>
                    <button
                      type="button"
                      className="primary-btn"
                      style={{ flex: 1, padding: '0.55rem 0.9rem', fontSize: '0.84rem' }}
                      disabled={Boolean(runningTaskId)}
                      onClick={() =>
                        onPreviewPayload?.(buildDuePayload(item), {
                          title: `Preview & Send: ${item.title}`,
                        })
                      }
                    >
                      👁️ Preview &amp; Send
                    </button>
                    <button
                      type="button"
                      className="secondary-btn"
                      style={{ padding: '0.55rem 0.85rem', fontSize: '0.82rem' }}
                      disabled={snoozingKey === item.key}
                      onClick={() => handleSnooze(item)}
                    >
                      {snoozingKey === item.key ? 'Snoozing...' : '💤 Snooze 1d'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* QUICK ONE-OFF WISH COMPOSER */}
      <div className="glass-panel no-pop" style={{ padding: '1.5rem' }}>
        <div style={{ marginBottom: '1.25rem' }}>
          <h3 style={{ marginBottom: '0.25rem' }}>Quick One-Off Wish Composer</h3>
          <p className="text-muted" style={{ fontSize: '0.82rem' }}>
            Send an ad-hoc email greeting to all clients, specific groups, or selected individuals.
          </p>
        </div>

        <div className="grid-2">
          <div className="form-group">
            <label htmlFor="quick-wish-sender">Sender Profile</label>
            <select
              id="quick-wish-sender"
              value={effectiveSenderId}
              onChange={(e) => setSenderId(e.target.value)}
            >
              {senders.length === 0 && <option value="">No sender profiles configured</option>}
              {senders.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.company_name || 'Sender'} ({s.email})
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="quick-wish-template">Load From Template (Optional)</label>
            <select
              id="quick-wish-template"
              value={templateId}
              onChange={(e) => handleTemplateSelect(e.target.value)}
            >
              <option value="">Custom / Blank Message</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.occasion_type})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid-2">
          <div className="form-group">
            <label htmlFor="quick-wish-occasion">Occasion / Event Label</label>
            <input
              id="quick-wish-occasion"
              type="text"
              value={occasion}
              onChange={(e) => setOccasion(e.target.value)}
              placeholder="e.g., Diwali Greetings, Thank You Note"
            />
          </div>

          <div className="form-group" style={{ justifyContent: 'flex-end' }}>
            <div className="toggle-row" style={{ padding: '0.35rem 0' }}>
              <div>
                <p style={{ fontWeight: 500, fontSize: '0.88rem', color: 'var(--text-light)' }}>
                  Include CC Recipients
                </p>
                <p className="text-muted" style={{ fontSize: '0.75rem' }}>
                  Copy each client&apos;s configured CC email(s).
                </p>
              </div>
              <label className="toggle-switch">
                <input
                  type="checkbox"
                  checked={includeCc}
                  onChange={(e) => setIncludeCcOverride(e.target.checked)}
                />
                <span className="toggle-slider" />
              </label>
            </div>
          </div>
        </div>

        {/* Target Audience */}
        <div className="form-group">
          <label>Target Audience</label>
          <div className="wishes-target-pills">
            {[
              { id: 'all', label: `All Active Clients (${clients.length})` },
              { id: 'groups', label: `Client Groups (${distinctGroups.length})` },
              { id: 'clients', label: `Select Clients (${selectedClientIds.length})` },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`wishes-subnav-btn ${targetMode === opt.id ? 'active' : ''}`}
                onClick={() => setTargetMode(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {targetMode === 'groups' && (
            <div style={{ marginTop: '0.75rem' }}>
              {distinctGroups.length === 0 ? (
                <p className="text-muted" style={{ fontSize: '0.82rem' }}>
                  No groups found in your Client Registry.
                </p>
              ) : (
                <div className="wishes-chip-row">
                  {distinctGroups.map((g) => {
                    const active = selectedGroupSet.has(g);
                    return (
                      <button
                        key={g}
                        type="button"
                        className={`wishes-subnav-btn ${active ? 'active' : ''}`}
                        onClick={() => toggleGroup(g)}
                      >
                        {active ? '✓ ' : ''}
                        {g} ({groupCounts.get(g) || 0})
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {targetMode === 'clients' && (
            <div style={{ marginTop: '0.75rem' }}>
              <input
                type="text"
                value={clientSearch}
                onChange={(e) => setClientSearch(e.target.value)}
                placeholder="Search clients by name, email, or group..."
                style={{ marginBottom: '0.5rem' }}
                aria-label="Search clients to target"
              />
              <div className="wishes-client-picker">
                {filteredClients.length === 0 ? (
                  <p className="text-muted" style={{ fontSize: '0.82rem', padding: '0.5rem' }}>
                    No clients match your search.
                  </p>
                ) : (
                  filteredClients.map((c) => {
                    const checked = selectedClientSet.has(c.id);
                    return (
                      <label key={c.id} className="wishes-client-picker-row">
                        <input
                          type="checkbox"
                          className="registry-checkbox"
                          checked={checked}
                          onChange={() => toggleClient(c.id)}
                        />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: '0.84rem', fontWeight: 500 }}>
                            {c.name}{' '}
                            {c.group_of && (
                              <span className="text-muted" style={{ fontSize: '0.74rem' }}>
                                ({c.group_of})
                              </span>
                            )}
                          </div>
                          <div className="text-muted" style={{ fontSize: '0.75rem' }}>
                            {c.email || 'No email'}
                          </div>
                        </div>
                        {Number(c.wishes_opt_out || 0) === 1 && (
                          <span className="stat-chip status-badge--danger">Opted Out</span>
                        )}
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* Placeholders & Message */}
        <div className="form-group">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <label htmlFor="quick-wish-subject" style={{ marginBottom: 0 }}>
              Email Subject
            </label>
            <div className="wishes-chip-row">
              <span className="text-muted" style={{ fontSize: '0.72rem' }}>
                Click to insert into focused Subject/Body:
              </span>
              {PLACEHOLDER_TOKENS.map((tok) => (
                <button
                  key={tok}
                  type="button"
                  className="token-chip-btn"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => insertToken(tok)}
                >
                  +{tok}
                </button>
              ))}
            </div>
          </div>
          <input
            ref={subjectInputRef}
            id="quick-wish-subject"
            type="text"
            value={customSubject}
            onFocus={() => {
              focusedFieldRef.current = 'subject';
            }}
            onChange={(e) => setCustomSubject(e.target.value)}
            placeholder="Warm Wishes from {company}"
          />
        </div>

        <div className="form-group">
          <label htmlFor="quick-wish-body">Email Message Body</label>
          <textarea
            ref={bodyTextareaRef}
            id="quick-wish-body"
            rows="6"
            value={customBody}
            onFocus={() => {
              focusedFieldRef.current = 'body';
            }}
            onChange={(e) => setCustomBody(e.target.value)}
            placeholder="Dear {name},&#10;&#10;Warm wishes on {occasion} from {company}!"
          />
        </div>

        {/* Banner Attachment */}
        <div className="form-group">
          <label>Optional Banner / Brochure Attachment (PNG, JPG, WEBP, GIF, PDF)</label>
          <input
            ref={fileInputRef}
            type="file"
            accept=".png,.jpg,.jpeg,.webp,.gif,.pdf"
            style={{ display: 'none' }}
            onChange={handleAttachmentUpload}
          />
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="secondary-btn"
              disabled={uploadingAttachment}
              onClick={() => fileInputRef.current?.click()}
            >
              {uploadingAttachment ? 'Uploading...' : '📎 Upload Attachment'}
            </button>
            {attachmentName && (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                <span className="stat-chip accent">📎 {attachmentName}</span>
                <button
                  type="button"
                  className="secondary-btn danger-outline-btn"
                  style={{ padding: '0.35rem 0.75rem', fontSize: '0.78rem' }}
                  onClick={() => {
                    setAttachmentPath('');
                    setAttachmentName('');
                  }}
                >
                  Remove Attachment
                </button>
              </div>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="secondary-btn"
            disabled={Boolean(runningTaskId)}
            onClick={() => {
              if (!validateQuickComposer()) return;
              onPreviewPayload?.(buildQuickPayload(), {
                title: 'Quick Wish Dry-Run Preview',
              });
            }}
          >
            👁️ Dry-Run Preview
          </button>
          <button
            type="button"
            className="primary-btn"
            style={{ width: 'auto' }}
            disabled={Boolean(runningTaskId)}
            onClick={() => {
              if (!validateQuickComposer()) return;
              onSendNow?.(buildQuickPayload());
            }}
          >
            ✉️ Send Now
          </button>
        </div>
      </div>
    </div>
  );
}
