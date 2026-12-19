// Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
import { useState, useEffect, useMemo, useCallback } from 'react';

const API_BASE = '/api';

export default function History({ onStatus, isActive }) {
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const fetchHistory = useCallback(async (signal) => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/history?limit=200`, signal ? { signal } : undefined);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setHistory(Array.isArray(data) ? data : []);
    } catch (err) {
      if (err.name === 'AbortError') return;
      console.error('Failed to load history', err);
      onStatus?.('Failed to load dispatch history.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onStatus]);

  useEffect(() => {
    if (!isActive) return;
    const controller = new AbortController();
    fetchHistory(controller.signal);
    return () => controller.abort();
  }, [isActive, fetchHistory]);

  const filteredHistory = useMemo(() => {
    const q = searchQuery.toLowerCase();
    if (!q) return history;
    return history.filter(
      (record) =>
        (record.recipient_name || '').toLowerCase().includes(q) ||
        (record.recipient_email || '').toLowerCase().includes(q) ||
        (record.template_name || '').toLowerCase().includes(q) ||
        (record.status || '').toLowerCase().includes(q) ||
        (record.file_names || '').toLowerCase().includes(q)
    );
  }, [history, searchQuery]);

  const getStatusBadge = (status) => {
    const s = (status || '').toLowerCase();
    if (s.includes('fail') || s.includes('error')) {
      return <span className="stat-chip status-badge--danger">Failed</span>;
    }
    if (s.includes('success') || s.includes('sent')) {
      return <span className="stat-chip status-badge--success">Success</span>;
    }
    return <span className="stat-chip">{status || 'Unknown'}</span>;
  };

  const formatDate = (isoString) => {
    if (!isoString) return 'Unknown';
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return 'Unknown';
    return date.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div className="animate-fade-in">
      <div className="page-header">
        <h1 className="page-title">Dispatch History</h1>
        <p className="page-subtitle">Audit log of all sent invoices and operations.</p>
      </div>

      <div className="registry-toolbar">
        <div className="registry-search-wrap">
          <span className="search-icon" aria-hidden="true">🔍</span>
          <input
            type="text"
            className="registry-search"
            placeholder="Search by client, email, or status..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Search dispatch history"
          />
          {searchQuery && (
            <button
              type="button"
              className="search-clear"
              aria-label="Clear search"
              onClick={() => setSearchQuery('')}
            >
              ✖
            </button>
          )}
        </div>
        <button
          type="button"
          className="secondary-btn"
          onClick={() => fetchHistory()}
          disabled={loading}
          style={{ padding: '0.6rem 1rem' }}
        >
          {loading ? '⏳ Refreshing...' : '🔄 Refresh Log'}
        </button>
      </div>

      <div className="registry-stats">
        <span className="stat-chip accent">Total Records: {history.length}</span>
        {searchQuery && <span className="stat-chip">Filtered: {filteredHistory.length}</span>}
      </div>

      <div className="glass-panel registry-table-wrap no-pop">
        <table className="registry-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Recipient</th>
              <th>Status</th>
              <th>Files Sent</th>
              <th>Details / Error</th>
            </tr>
          </thead>
          <tbody>
            {filteredHistory.length === 0 ? (
              <tr>
                <td colSpan="5" style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                  {history.length === 0 ? 'No dispatch history found.' : 'No records match your search.'}
                </td>
              </tr>
            ) : (
              filteredHistory.map((record) => (
                <tr key={record.id} className="registry-row">
                  <td className="registry-cell date-cell">{formatDate(record.dispatched_at)}</td>
                  <td className="registry-cell">
                    <div style={{ fontWeight: 500 }}>{record.recipient_name}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      {record.recipient_email}
                    </div>
                  </td>
                  <td className="registry-cell">{getStatusBadge(record.status)}</td>
                  <td className="registry-cell" style={{ maxWidth: '150px' }}>
                    <div
                      style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontSize: '0.8rem' }}
                      title={record.file_names}
                    >
                      {record.file_names || 'N/A'}
                    </div>
                  </td>
                  <td className="registry-cell">
                    {record.error_message ? (
                      <span className="status-text-danger" style={{ fontSize: '0.85rem' }}>
                        {record.error_message}
                      </span>
                    ) : (
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                        Template: {record.template_name}
                      </span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
