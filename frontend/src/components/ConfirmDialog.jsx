// Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
import { useEffect, useId, useRef } from 'react';

export default function ConfirmDialog({
  isOpen,
  icon = '⚠️',
  title = 'Confirm Action',
  message = '',
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  loading = false,
  onConfirm,
  onCancel,
}) {
  const dialogRef = useRef(null);
  const pressedOutsideRef = useRef(false);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  const isOutsideDialog = (e, dialog) => {
    const rect = dialog.getBoundingClientRect();
    return (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    );
  };

  const handleCancel = (e) => {
    e.preventDefault();
    if (!loading) {
      onCancel?.();
    }
  };

  const handlePointerDown = (e) => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    pressedOutsideRef.current = isOutsideDialog(e, dialog);
  };

  const handlePointerUp = (e) => {
    const dialog = dialogRef.current;
    if (!dialog || loading) return;
    if (pressedOutsideRef.current && isOutsideDialog(e, dialog)) {
      onCancel?.();
    }
    pressedOutsideRef.current = false;
  };

  const confirmBtnClass = variant === 'primary' ? 'primary-btn' : 'danger-btn';

  return (
    <dialog
      ref={dialogRef}
      className="confirm-dialog-modal glass-panel no-pop"
      aria-labelledby={titleId}
      aria-describedby={message ? descId : undefined}
      onCancel={handleCancel}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
    >
      {isOpen && (
        <div className="confirm-dialog-body animate-fade-in">
          {icon && (
            <div className="confirm-icon" aria-hidden="true">
              {icon}
            </div>
          )}
          <h3 id={titleId}>{title}</h3>
          {message && (
            <p id={descId} className="text-muted confirm-message">
              {message}
            </p>
          )}
          <div className="confirm-actions">
            <button
              type="button"
              className="secondary-btn"
              onClick={onCancel}
              disabled={loading}
              autoFocus
            >
              {cancelLabel}
            </button>
            <button
              type="button"
              className={confirmBtnClass}
              style={{ width: 'auto' }}
              onClick={onConfirm}
              disabled={loading}
            >
              {loading ? 'Processing...' : confirmLabel}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
