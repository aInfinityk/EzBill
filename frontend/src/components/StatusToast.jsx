// Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
import { useEffect } from 'react';

/**
 * Floating status notification with circular loader / icons.
 * types: 'loading', 'success', 'error', 'info'
 */
export default function StatusToast({ status, onClear }) {
  const { message, type } = status;

  useEffect(() => {
    if (type !== 'loading') {
      const timer = setTimeout(() => {
        onClear();
      }, 5000);
      return () => clearTimeout(timer);
    }
  }, [type, onClear]);

  const getIcon = () => {
    switch (type) {
      case 'loading':
        return <div className="spinner" aria-hidden="true" />;
      case 'success':
        return (
          <span className="success-icon-anim status-text-success" style={{ fontSize: '1.2rem' }} aria-hidden="true">
            ✔
          </span>
        );
      case 'error':
        return (
          <span className="status-text-danger" style={{ fontSize: '1.2rem', fontWeight: 'bold' }} aria-hidden="true">
            !
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <div
      className="status-toast animate-fade-in"
      role={type === 'error' ? 'alert' : 'status'}
      aria-live={type === 'error' ? 'assertive' : 'polite'}
    >
      {getIcon()}
      <div className="toast-message">
        {type === 'error' && (
          <span className="status-text-danger" style={{ marginRight: '0.5rem' }}>
            Error:
          </span>
        )}
        {message}
      </div>
      {type !== 'loading' && (
        <button
          type="button"
          className="icon-btn"
          style={{ marginLeft: '0.5rem', fontSize: '0.8rem' }}
          onClick={onClear}
          aria-label="Dismiss notification"
          title="Dismiss"
        >
          ❌
        </button>
      )}
    </div>
  );
}
