// Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
import { useEffect, useId, useRef } from 'react';

export function NewClientPromptModal({
  isOpen,
  receiverName,
  receiverEmail,
  onSkipAndSend,
  onSaveAndSend,
}) {
  const dialogRef = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  return (
    <dialog
      ref={dialogRef}
      className="confirm-dialog-modal glass-panel no-pop"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onSkipAndSend();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onSkipAndSend();
      }}
    >
      {isOpen && (
        <div className="confirm-dialog-body animate-fade-in">
          <div className="confirm-icon" aria-hidden="true">📋</div>
          <h3 id={titleId}>New Client Detected</h3>
          <p className="text-muted confirm-message">
            <strong className="text-strong">{receiverName}</strong> ({receiverEmail}) is not in your Registry.
            <br />Would you like to save them for future dispatches?
          </p>
          <div className="confirm-actions">
            <button type="button" className="secondary-btn" onClick={onSkipAndSend}>
              Skip &amp; Send
            </button>
            <button type="button" className="primary-btn" style={{ width: 'auto' }} onClick={onSaveAndSend} autoFocus>
              Save &amp; Send
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}

export function UpdateClientPromptModal({
  isOpen,
  diffData,
  receiverName,
  updateFields,
  onToggleField,
  ccAction,
  onChangeCcAction,
  onSkipAndSend,
  onUpdateAndSend,
}) {
  const dialogRef = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  return (
    <dialog
      ref={dialogRef}
      className="modal-form-dialog glass-panel no-pop"
      style={{ maxWidth: '540px' }}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onSkipAndSend();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onSkipAndSend();
      }}
    >
      {isOpen && diffData && (
        <div className="modal-form-inner animate-fade-in">
          <div className="confirm-icon" style={{ fontSize: '2.5rem', marginBottom: '1rem', textAlign: 'center' }} aria-hidden="true">🔄</div>
          <h3 id={titleId} style={{ textAlign: 'center', marginBottom: '0.5rem' }}>Update Registry Records?</h3>
          <p className="text-muted" style={{ margin: '0.5rem 0 1.5rem', fontSize: '0.85rem', lineHeight: 1.5, textAlign: 'center' }}>
            We detected changes for existing client <strong className="text-strong">{receiverName}</strong>.
            Select which details to sync to the Registry:
          </p>

          <div className="client-diff-list">
            {diffData.email && (
              <div className="client-diff-card">
                <div style={{ flex: 1 }}>
                  <span className="client-diff-label">Email Address</span>
                  <span className="client-diff-old">{diffData.email.old || '—'}</span>
                  <span className="client-diff-new">➔ {diffData.email.new}</span>
                </div>
                <input
                  type="checkbox"
                  className="registry-checkbox"
                  checked={updateFields.email}
                  onChange={(e) => onToggleField('email', e.target.checked)}
                />
              </div>
            )}

            {diffData.phone && (
              <div className="client-diff-card">
                <div style={{ flex: 1 }}>
                  <span className="client-diff-label">Phone Number</span>
                  <span className="client-diff-old">{diffData.phone.old || '—'}</span>
                  <span className="client-diff-new">➔ {diffData.phone.new}</span>
                </div>
                <input
                  type="checkbox"
                  className="registry-checkbox"
                  checked={updateFields.phone}
                  onChange={(e) => onToggleField('phone', e.target.checked)}
                />
              </div>
            )}

            {diffData.group_of && (
              <div className="client-diff-card">
                <div style={{ flex: 1 }}>
                  <span className="client-diff-label">Group / Parent</span>
                  <span className="client-diff-old">{diffData.group_of.old || '—'}</span>
                  <span className="client-diff-new">➔ {diffData.group_of.new}</span>
                </div>
                <input
                  type="checkbox"
                  className="registry-checkbox"
                  checked={updateFields.group_of}
                  onChange={(e) => onToggleField('group_of', e.target.checked)}
                />
              </div>
            )}

            {diffData.cc && (
              <div className="client-diff-card client-diff-card--column">
                <span className="client-diff-label" style={{ marginBottom: '0.25rem' }}>CC Email (Carbon Copy)</span>
                <div style={{ marginBottom: '0.5rem' }}>
                  <span className="client-diff-old">{diffData.cc.old || '—'}</span>
                  <span className="client-diff-new">➔ {diffData.cc.new}</span>
                </div>
                <div className="client-diff-radio-row">
                  <label className="client-diff-radio">
                    <input type="radio" name="ccAction" value="append" checked={ccAction === 'append'} onChange={() => onChangeCcAction('append')} />
                    Append
                  </label>
                  <label className="client-diff-radio">
                    <input type="radio" name="ccAction" value="replace" checked={ccAction === 'replace'} onChange={() => onChangeCcAction('replace')} />
                    Replace
                  </label>
                  <label className="client-diff-radio">
                    <input type="radio" name="ccAction" value="skip" checked={ccAction === 'skip'} onChange={() => onChangeCcAction('skip')} />
                    Keep Existing
                  </label>
                </div>
              </div>
            )}
          </div>

          <div className="modal-actions" style={{ justifyContent: 'flex-end', gap: '0.75rem' }}>
            <button type="button" className="secondary-btn" onClick={onSkipAndSend}>
              Skip Update &amp; Send
            </button>
            <button type="button" className="primary-btn" style={{ width: 'auto' }} onClick={onUpdateAndSend} autoFocus>
              Update &amp; Send
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
