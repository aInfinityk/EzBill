// Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
import { useMemo, useRef, useState } from 'react';
import ConfirmDialog from '../ConfirmDialog';

const API_BASE = '/api';
const PLACEHOLDER_TOKENS = ['{name}', '{company}', '{group}', '{occasion}', '{year}'];
const OCCASION_TYPES = [
  { value: 'festival', label: 'Festival' },
  { value: 'occasion', label: 'Occasion / Business' },
  { value: 'birthday', label: 'Birthday' },
  { value: 'anniversary', label: 'Anniversary' },
];

const EMPTY_FORM = {
  id: '',
  name: '',
  occasion_type: 'festival',
  subject: '',
  body: '',
  attachment_path: '',
  attachment_name: '',
};

function renderSampleText(str, context) {
  if (!str) return '';
  return str.replace(/\{(name|company|group|occasion|year)\}/g, (_, key) => context[key] ?? `{${key}}`);
}

export default function TemplateStudioPanel({
  settings,
  templates,
  onStatus,
  onMutated,
}) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [originalSnapshot, setOriginalSnapshot] = useState(JSON.stringify(EMPTY_FORM));
  const [saving, setSaving] = useState(false);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const subjectInputRef = useRef(null);
  const bodyTextareaRef = useRef(null);
  const focusedFieldRef = useRef('body');
  const fileInputRef = useRef(null);

  const isEditing = Boolean(form.id);
  const isDirty = isEditing
    ? JSON.stringify(form) !== originalSnapshot
    : Boolean(
        form.name.trim() ||
          form.subject.trim() ||
          form.body.trim() ||
          form.attachment_name
      );

  const sampleContext = useMemo(() => {
    const company =
      settings?.senders?.[0]?.company_name ||
      settings?.company_name ||
      'EzBill';
    return {
      name: 'Aarav Mehta',
      company,
      group: 'VIP Clients',
      occasion: form.name.trim() || 'Festive Greetings',
      year: String(new Date().getFullYear()),
    };
  }, [settings, form.name]);

  const selectTemplate = (tpl) => {
    const next = {
      id: tpl.id,
      name: tpl.name || '',
      occasion_type: tpl.occasion_type || 'festival',
      subject: tpl.subject || '',
      body: tpl.body || '',
      attachment_path: tpl.attachment_path || '',
      attachment_name: tpl.attachment_name || '',
    };
    setForm(next);
    setOriginalSnapshot(JSON.stringify(next));
  };

  const resetForm = () => {
    setForm(EMPTY_FORM);
    setOriginalSnapshot(JSON.stringify(EMPTY_FORM));
  };

  const insertToken = (token) => {
    const targetField = focusedFieldRef.current === 'subject' ? 'subject' : 'body';
    const el = targetField === 'subject' ? subjectInputRef.current : bodyTextareaRef.current;
    const currentVal = form[targetField] || '';

    if (el && typeof el.selectionStart === 'number') {
      const start = el.selectionStart;
      const end = el.selectionEnd ?? start;
      const nextVal = currentVal.slice(0, start) + token + currentVal.slice(end);
      setForm((prev) => ({ ...prev, [targetField]: nextVal }));
      requestAnimationFrame(() => {
        el.focus();
        const cursor = start + token.length;
        el.setSelectionRange(cursor, cursor);
      });
    } else {
      setForm((prev) => ({ ...prev, [targetField]: `${currentVal}${token}` }));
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
      setForm((prev) => ({
        ...prev,
        attachment_path: data.attachment_path || '',
        attachment_name: data.attachment_name || file.name,
      }));
      onStatus?.(`Uploaded attachment: ${data.attachment_name || file.name}`, 'success');
    } catch (err) {
      onStatus?.(err.message || 'Failed to upload attachment.', 'error');
    } finally {
      setUploadingAttachment(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (saving) return;
    if (!form.name.trim()) {
      onStatus?.('Template name is required.', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        occasion_type: form.occasion_type,
        subject: form.subject.trim(),
        body: form.body,
        attachment_path: form.attachment_path,
        attachment_name: form.attachment_name,
      };
      const url = isEditing
        ? `${API_BASE}/wishes/templates/${form.id}`
        : `${API_BASE}/wishes/templates`;
      const res = await fetch(url, {
        method: isEditing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || `Failed to save template (HTTP ${res.status})`);
      }
      if (data.data) {
        selectTemplate(data.data);
      }
      onStatus?.(
        isEditing
          ? `Updated template "${payload.name}".`
          : `Created template "${payload.name}".`,
        'success'
      );
      await onMutated?.();
    } catch (err) {
      onStatus?.(err.message || 'Failed to save template.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete || deleting) return;
    setDeleting(true);
    try {
      const res = await fetch(`${API_BASE}/wishes/templates/${confirmDelete.id}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || `Failed to delete template (HTTP ${res.status})`);
      }
      onStatus?.(`Deleted template "${confirmDelete.name}".`, 'success');
      if (form.id === confirmDelete.id) {
        resetForm();
      }
      setConfirmDelete(null);
      await onMutated?.();
    } catch (err) {
      onStatus?.(err.message || 'Failed to delete template.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="animate-fade-in">
      {/* TEMPLATE LIBRARY */}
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
            <h3 style={{ marginBottom: '0.25rem' }}>Wish Template Library</h3>
            <p className="text-muted" style={{ fontSize: '0.82rem' }}>
              Select a template to edit or create a reusable wish design with banner attachments.
            </p>
          </div>
          <button
            type="button"
            className="primary-btn"
            style={{ width: 'auto', padding: '0.55rem 1.05rem', fontSize: '0.86rem' }}
            onClick={resetForm}
          >
            + New Template
          </button>
        </div>

        {templates.length === 0 ? (
          <div className="wishes-preview-box" style={{ textAlign: 'center', padding: '1.5rem' }}>
            <p className="text-muted">No templates found. Create your first wish template below.</p>
          </div>
        ) : (
          <div className="wishes-card-grid">
            {templates.map((tpl) => {
              const selected = form.id === tpl.id;
              return (
                <div
                  key={tpl.id}
                  className="wishes-card"
                  style={selected ? { borderColor: 'var(--primary)' } : undefined}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                    <h4 style={{ fontSize: '0.98rem', marginBottom: '0.25rem' }}>{tpl.name}</h4>
                    <span className="stat-chip accent">{tpl.occasion_type}</span>
                  </div>
                  <p
                    className="text-muted"
                    style={{
                      fontSize: '0.8rem',
                      marginBottom: '0.65rem',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                    title={tpl.subject}
                  >
                    {tpl.subject || '(No subject)'}
                  </p>
                  {tpl.attachment_name && (
                    <div style={{ marginBottom: '0.65rem' }}>
                      <span className="stat-chip">📎 {tpl.attachment_name}</span>
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: '0.5rem', marginTop: 'auto' }}>
                    <button
                      type="button"
                      className="secondary-btn"
                      style={{ flex: 1, padding: '0.45rem 0.75rem', fontSize: '0.8rem' }}
                      onClick={() => selectTemplate(tpl)}
                    >
                      {selected ? '✏️ Editing' : '✏️ Edit'}
                    </button>
                    <button
                      type="button"
                      className="secondary-btn danger-outline-btn"
                      style={{ padding: '0.45rem 0.75rem', fontSize: '0.8rem' }}
                      onClick={() => setConfirmDelete(tpl)}
                    >
                      🗑 Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* TEMPLATE EDITOR + LIVE SAMPLE PREVIEW */}
      <div className="grid-2" style={{ alignItems: 'start' }}>
        <form className="glass-panel no-pop" style={{ padding: '1.5rem' }} onSubmit={handleSave}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <h3>{isEditing ? `Edit Template: ${form.name || 'Untitled'}` : 'Create New Template'}</h3>
            {isEditing && (
              <button type="button" className="secondary-btn" style={{ padding: '0.35rem 0.75rem', fontSize: '0.78rem' }} onClick={resetForm}>
                + Create New Instead
              </button>
            )}
          </div>

          <div className="grid-2">
            <div className="form-group">
              <label htmlFor="tpl-name">Template Name *</label>
              <input
                id="tpl-name"
                type="text"
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="e.g., Diwali Greetings"
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="tpl-occasion-type">Occasion Type</label>
              <select
                id="tpl-occasion-type"
                value={form.occasion_type}
                onChange={(e) => setForm((prev) => ({ ...prev, occasion_type: e.target.value }))}
              >
                {OCCASION_TYPES.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-group">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.45rem' }}>
              <label htmlFor="tpl-subject" style={{ marginBottom: 0 }}>
                Email Subject
              </label>
              <div className="wishes-chip-row">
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
              id="tpl-subject"
              type="text"
              value={form.subject}
              onFocus={() => {
                focusedFieldRef.current = 'subject';
              }}
              onChange={(e) => setForm((prev) => ({ ...prev, subject: e.target.value }))}
              placeholder="Warm Wishes from {company}"
            />
          </div>

          <div className="form-group">
            <label htmlFor="tpl-body">Email Body</label>
            <textarea
              ref={bodyTextareaRef}
              id="tpl-body"
              rows="7"
              value={form.body}
              onFocus={() => {
                focusedFieldRef.current = 'body';
              }}
              onChange={(e) => setForm((prev) => ({ ...prev, body: e.target.value }))}
              placeholder="Dear {name},&#10;&#10;Warm wishes on {occasion}!"
            />
          </div>

          <div className="form-group">
            <label>Template Banner / Attachment (Optional)</label>
            <input
              ref={fileInputRef}
              type="file"
              accept=".png,.jpg,.jpeg,.webp,.gif,.pdf"
              style={{ display: 'none' }}
              onChange={handleAttachmentUpload}
            />
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="secondary-btn"
                disabled={uploadingAttachment}
                onClick={() => fileInputRef.current?.click()}
              >
                {uploadingAttachment ? 'Uploading...' : '📎 Upload Banner'}
              </button>
              {form.attachment_name && (
                <>
                  <span className="stat-chip accent">📎 {form.attachment_name}</span>
                  <button
                    type="button"
                    className="secondary-btn danger-outline-btn"
                    style={{ padding: '0.35rem 0.75rem', fontSize: '0.78rem' }}
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        attachment_path: '',
                        attachment_name: '',
                      }))
                    }
                  >
                    Remove Attachment
                  </button>
                </>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', flexWrap: 'wrap' }}>
            {isEditing && (
              <button
                type="button"
                className="secondary-btn danger-outline-btn"
                onClick={() => setConfirmDelete(form)}
              >
                Delete
              </button>
            )}
            <button type="button" className="secondary-btn" onClick={resetForm}>
              Reset
            </button>
            <button
              type="submit"
              className={`save-state-btn ${isDirty ? 'is-dirty' : 'is-clean'}`}
              disabled={saving || (isEditing && !isDirty)}
            >
              {saving ? (
                'Saving...'
              ) : isEditing ? (
                isDirty ? (
                  <>
                    <span className="dirty-dot" aria-hidden="true" />
                    Update Template
                  </>
                ) : (
                  '✓ Saved'
                )
              ) : isDirty ? (
                <>
                  <span className="dirty-dot" aria-hidden="true" />
                  Create Template
                </>
              ) : (
                'Create Template'
              )}
            </button>
          </div>
        </form>

        {/* LIVE SAMPLE PREVIEW CARD */}
        <div className="glass-panel no-pop" style={{ padding: '1.5rem' }}>
          <h3 style={{ marginBottom: '0.25rem' }}>Live Sample Preview</h3>
          <p className="text-muted" style={{ fontSize: '0.8rem', marginBottom: '1rem' }}>
            Previewing with sample client <strong>{sampleContext.name}</strong> ({sampleContext.group}).
          </p>

          <div className="wishes-preview-box">
            <div style={{ fontSize: '0.74rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--primary)', marginBottom: '0.5rem' }}>
              Email Output
            </div>
            <div style={{ fontSize: '0.86rem', marginBottom: '0.35rem' }}>
              <span className="text-muted">From: </span>
              <strong>{sampleContext.company}</strong>
            </div>
            <div
              style={{
                fontSize: '0.9rem',
                marginBottom: '0.75rem',
                paddingBottom: '0.6rem',
                borderBottom: '1px solid var(--border-subtle)',
              }}
            >
              <span className="text-muted">Subject: </span>
              <strong>{renderSampleText(form.subject, sampleContext) || '(No subject)'}</strong>
            </div>
            <div style={{ whiteSpace: 'pre-wrap', fontSize: '0.9rem', lineHeight: 1.6, minHeight: '140px' }}>
              {renderSampleText(form.body, sampleContext) || (
                <span className="text-muted">Start typing your message body to preview it live...</span>
              )}
            </div>
            {form.attachment_name && (
              <div style={{ marginTop: '1rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border-subtle)' }}>
                <span className="stat-chip accent">📎 Attachment: {form.attachment_name}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        isOpen={Boolean(confirmDelete)}
        icon="🗑️"
        title="Delete Wish Template?"
        message={
          confirmDelete ? (
            <>
              Are you sure you want to delete <strong>{confirmDelete.name}</strong>? Any campaigns using it will keep their custom message or fall back to empty template.
            </>
          ) : (
            ''
          )
        }
        confirmLabel="Yes, Delete"
        cancelLabel="Cancel"
        variant="danger"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
