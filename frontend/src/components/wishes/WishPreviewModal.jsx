// Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
import { useEffect, useId, useState } from 'react';

const API_BASE = '/api';

const SKIP_REASON_LABELS = {
  already_sent: 'Already sent this year',
  opted_out: 'Opted out of wishes',
  missing_email: 'Missing or invalid email',
  duplicate_email: 'Duplicate email address',
  other: 'Other',
};

export default function WishPreviewModal({
  isOpen,
  payload,
  title = 'Wish Batch Dry-Run Preview',
  confirmLabel = 'Confirm & Send Now',
  allowEmptyOnConfirm = false,
  onConfirm,
  onClose,
}) {
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [activeListTab, setActiveListTab] = useState('eligible');
  const titleId = useId();

  useEffect(() => {
    if (!isOpen || !payload) return;
    const controller = new AbortController();

    const loadPreview = async () => {
      try {
        const res = await fetch(`${API_BASE}/wishes/preview`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.detail || `Preview failed (HTTP ${res.status})`);
        }
        if (!controller.signal.aborted) {
          setPreview(data);
          setError('');
          setLoading(false);
        }
      } catch (err) {
        if (err.name === 'AbortError') return;
        if (!controller.signal.aborted) {
          setError(err.message || 'Unable to generate dry-run preview.');
          setLoading(false);
        }
      }
    };

    loadPreview();
    return () => controller.abort();
  }, [isOpen, payload]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !submitting) {
        onClose?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, submitting, onClose]);

  if (!isOpen) return null;

  const handleConfirm = async () => {
    if (submitting || !preview) return;
    setSubmitting(true);
    try {
      await onConfirm?.(preview);
    } finally {
      setSubmitting(false);
    }
  };

  const skipEntries = Object.entries(preview?.skip_counts || {}).filter(([, count]) => count > 0);
  const hasEmptyBody = !preview?.sample_body || !preview.sample_body.trim();
  const capExceeded = Boolean(preview && preview.eligible_count > preview.remaining_cap);
  const canConfirm = Boolean(
    !loading &&
      !error &&
      preview &&
      preview.sender_valid &&
      !hasEmptyBody &&
      (allowEmptyOnConfirm || preview.eligible_count > 0)
  );

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          onClose?.();
        }
      }}
    >
      <div className="modal-form glass-panel no-pop wishes-modal-wide">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '1rem',
            marginBottom: '1rem',
          }}
        >
          <div>
            <h3 id={titleId} style={{ marginBottom: '0.25rem' }}>
              {title}
            </h3>
            <p className="text-muted" style={{ fontSize: '0.82rem' }}>
              Dry-run verification — no emails have been dispatched yet.
            </p>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close preview modal"
            onClick={() => !submitting && onClose?.()}
            disabled={submitting}
          >
            ✕
          </button>
        </div>

        {loading && (
          <div className="wishes-preview-box" style={{ textAlign: 'center', padding: '2.5rem 1rem' }}>
            <div className="spinner" style={{ margin: '0 auto 0.75rem' }} />
            <p className="text-muted">Evaluating recipients, daily cap headroom, and template rendering...</p>
          </div>
        )}

        {!loading && error && (
          <div
            className="wishes-preview-box"
            style={{
              borderColor: 'var(--status-danger-border)',
              background: 'var(--status-danger-bg)',
              marginBottom: '1rem',
            }}
          >
            <strong className="status-text-danger">Preview Error</strong>
            <p className="status-text-danger" style={{ fontSize: '0.85rem', marginTop: '0.35rem' }}>
              {error}
            </p>
          </div>
        )}

        {!loading && !error && preview && (
          <>
            {/* Summary Stat Chips */}
            <div className="wishes-chip-row" style={{ marginBottom: '1rem' }}>
              <span className="stat-chip status-badge--success">
                Eligible: {preview.eligible_count}
              </span>
              <span className="stat-chip">
                Skipped: {preview.skipped_count}
              </span>
              <span className={`stat-chip ${preview.remaining_cap === 0 ? 'status-badge--danger' : 'accent'}`}>
                Daily Cap: {preview.remaining_cap} / {preview.daily_cap} remaining ({preview.sent_today} sent today)
              </span>
              {preview.attachment_name && (
                <span className="stat-chip accent">📎 {preview.attachment_name}</span>
              )}
            </div>

            {/* Warnings */}
            {!preview.sender_valid && (
              <div
                className="wishes-due-banner"
                style={{
                  borderColor: 'var(--status-danger-border)',
                  background: 'var(--status-danger-bg)',
                  marginBottom: '0.75rem',
                }}
              >
                <span className="status-text-danger" style={{ fontSize: '0.85rem', fontWeight: 600 }}>
                  ⚠️ No valid sender profile is selected or configured. Select an active sender before sending.
                </span>
              </div>
            )}

            {hasEmptyBody && (
              <div
                className="wishes-due-banner"
                style={{
                  borderColor: 'var(--status-danger-border)',
                  background: 'var(--status-danger-bg)',
                  marginBottom: '0.75rem',
                }}
              >
                <span className="status-text-danger" style={{ fontSize: '0.85rem', fontWeight: 600 }}>
                  ⚠️ Message body is empty. Select a template or enter a custom body before sending.
                </span>
              </div>
            )}

            {preview.attachment_missing && (
              <div
                className="wishes-due-banner"
                style={{
                  borderColor: 'var(--status-warning-border)',
                  background: 'var(--status-warning-bg)',
                  marginBottom: '0.75rem',
                }}
              >
                <span className="status-text-warning" style={{ fontSize: '0.85rem', fontWeight: 600 }}>
                  ⚠️ Configured attachment file is missing on disk and will not be attached.
                </span>
              </div>
            )}

            {capExceeded && (
              <div
                className="wishes-due-banner"
                style={{
                  borderColor: 'var(--status-warning-border)',
                  background: 'var(--status-warning-bg)',
                  marginBottom: '0.75rem',
                }}
              >
                <span className="status-text-warning" style={{ fontSize: '0.85rem', fontWeight: 600 }}>
                  ⚠️ Daily cap headroom ({preview.remaining_cap}) is smaller than eligible recipients ({preview.eligible_count}). Remaining recipients will be deferred.
                </span>
              </div>
            )}

            {/* Skip Breakdown */}
            {skipEntries.length > 0 && (
              <div className="wishes-skip-list" style={{ marginBottom: '1rem' }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.4rem', color: 'var(--text-muted)' }}>
                  Skip Breakdown
                </div>
                <div className="wishes-chip-row">
                  {skipEntries.map(([reason, count]) => (
                    <span key={reason} className="stat-chip">
                      {SKIP_REASON_LABELS[reason] || reason}: {count}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Sample Rendered Message */}
            <div className="wishes-preview-box" style={{ marginBottom: '1rem' }}>
              <div style={{ fontSize: '0.74rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--primary)', marginBottom: '0.5rem' }}>
                Sample Rendered Email
              </div>
              <div style={{ fontSize: '0.84rem', marginBottom: '0.35rem' }}>
                <span className="text-muted">From: </span>
                <strong>{preview.company_name}</strong>{' '}
                <span className="text-muted">&lt;{preview.sender_email || 'No sender'}&gt;</span>
              </div>
              <div style={{ fontSize: '0.88rem', marginBottom: '0.65rem', paddingBottom: '0.55rem', borderBottom: '1px solid var(--border-subtle)' }}>
                <span className="text-muted">Subject: </span>
                <strong>{preview.sample_subject || '(No subject — default occasion header will be used)'}</strong>
              </div>
              <div style={{ whiteSpace: 'pre-wrap', fontSize: '0.88rem', lineHeight: 1.55 }}>
                {preview.sample_body || <span className="text-muted">(Empty message body)</span>}
              </div>
            </div>

            {/* Eligible / Skipped Recipient Tables */}
            <div className="wishes-subnav" style={{ marginBottom: '0.75rem' }}>
              <button
                type="button"
                className={`wishes-subnav-btn ${activeListTab === 'eligible' ? 'active' : ''}`}
                onClick={() => setActiveListTab('eligible')}
              >
                Eligible Recipients ({preview.eligible_count})
              </button>
              <button
                type="button"
                className={`wishes-subnav-btn ${activeListTab === 'skipped' ? 'active' : ''}`}
                onClick={() => setActiveListTab('skipped')}
              >
                Skipped ({preview.skipped_count})
              </button>
            </div>

            <div className="registry-table-wrap" style={{ maxHeight: '220px', overflowY: 'auto' }}>
              {activeListTab === 'eligible' ? (
                <table className="registry-table" style={{ minWidth: '520px' }}>
                  <thead>
                    <tr>
                      <th>Client</th>
                      <th>Email</th>
                      <th>CC</th>
                      <th>Group</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.eligible.length === 0 ? (
                      <tr>
                        <td colSpan="4" className="registry-cell text-muted" style={{ textAlign: 'center', padding: '1.25rem' }}>
                          No eligible recipients match this selection.
                        </td>
                      </tr>
                    ) : (
                      preview.eligible.map((c) => (
                        <tr key={c.id || c.email} className="registry-row">
                          <td className="registry-cell">{c.name || '—'}</td>
                          <td className="registry-cell">{c.email}</td>
                          <td className="registry-cell text-muted">{c.cc || '—'}</td>
                          <td className="registry-cell text-muted">{c.group_of || '—'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              ) : (
                <table className="registry-table" style={{ minWidth: '480px' }}>
                  <thead>
                    <tr>
                      <th>Client</th>
                      <th>Email</th>
                      <th>Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.skipped.length === 0 ? (
                      <tr>
                        <td colSpan="3" className="registry-cell text-muted" style={{ textAlign: 'center', padding: '1.25rem' }}>
                          No skipped recipients.
                        </td>
                      </tr>
                    ) : (
                      preview.skipped.map((item, idx) => (
                        <tr key={`${item.id || item.email}-${idx}`} className="registry-row">
                          <td className="registry-cell">{item.name || '—'}</td>
                          <td className="registry-cell text-muted">{item.email || '—'}</td>
                          <td className="registry-cell">
                            <span className="stat-chip">
                              {SKIP_REASON_LABELS[item.reason] || item.reason}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              )}
            </div>
          </>
        )}

        <div className="modal-actions">
          <button
            type="button"
            className="secondary-btn"
            onClick={() => !submitting && onClose?.()}
            disabled={submitting}
          >
            Close
          </button>
          <button
            type="button"
            className="primary-btn"
            style={{ width: 'auto' }}
            onClick={handleConfirm}
            disabled={!canConfirm || submitting}
          >
            {submitting ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
