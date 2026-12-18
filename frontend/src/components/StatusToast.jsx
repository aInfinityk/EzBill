// Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
import { useEffect } from 'react';

/**
 * Modern floating status notification with circular loader / icons.
 * types: 'loading', 'success', 'error'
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
        return <div className="spinner"></div>;
      case 'success':
        return <span className="success-icon-anim" style={{ color: '#34d399', fontSize: '1.2rem' }}>✔</span>;
      case 'error':
        return <span style={{ color: '#f87171', fontSize: '1.2rem', fontWeight: 'bold' }}>!</span>;
      default:
        return null;
    }
  };

  return (
    <div className="status-toast animate-fade-in">
      {getIcon()}
      <div className="toast-message">
        {type === 'error' && <span style={{ color: '#f87171', marginRight: '0.5rem' }}>Error:</span>}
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
