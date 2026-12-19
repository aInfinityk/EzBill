// Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
import { useMemo, useState } from 'react';

const SOURCE_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'quick', label: 'Quick' },
  { id: 'campaign', label: 'Campaigns' },
  { id: 'milestone', label: 'Milestones' },
];

export default function LogsPreferencesPanel({
  settings,
  logs,
  logsLoading,
  sourceFilter,
  onChangeSourceFilter,
  onReloadLogs,
  onPatchSettings,
  onPreferencesSaved,
  onStatus,
}) {
  const [overrides, setOverrides] = useState({});
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const prefs = useMemo(
    () => ({
      wishes_enabled: settings?.wishes_enabled !== false,
      wishes_always_prompt_scheduled: settings?.wishes_always_prompt_scheduled !== false,
      wishes_send_hour: settings?.wishes_send_hour ?? 10,
      wishes_grace_days: settings?.wishes_grace_days ?? 1,
      wishes_batch_delay_seconds: settings?.wishes_batch_delay_seconds ?? 3,
      wishes_daily_cap: settings?.wishes_daily_cap ?? 150,
      wishes_include_cc_default: Boolean(settings?.wishes_include_cc_default),
      ...overrides,
    }),
    [settings, overrides]
  );

  const isDirty = Object.keys(overrides).length > 0;

  const updatePref = (key, value) => {
    setOverrides((prev) => ({ ...prev, [key]: value }));
  };

  const clampInt = (val, min, max, fallback) => {
    const num = parseInt(val, 10);
    if (Number.isNaN(num)) return fallback;
    return Math.min(max, Math.max(min, num));
  };

  const handleSavePrefs = async (e) => {
    e.preventDefault();
    if (savingPrefs) return;
    setSavingPrefs(true);
    try {
      const payload = {
        wishes_enabled: Boolean(prefs.wishes_enabled),
        wishes_always_prompt_scheduled: Boolean(prefs.wishes_always_prompt_scheduled),
        wishes_send_hour: clampInt(prefs.wishes_send_hour, 0, 23, 10),
        wishes_grace_days: clampInt(prefs.wishes_grace_days, 0, 14, 1),
        wishes_batch_delay_seconds: clampInt(prefs.wishes_batch_delay_seconds, 0, 30, 3),
        wishes_daily_cap: clampInt(prefs.wishes_daily_cap, 1, 500, 150),
        wishes_include_cc_default: Boolean(prefs.wishes_include_cc_default),
      };
      const ok = await onPatchSettings?.(payload);
      if (!ok) {
        throw new Error('Failed to save Wishes preferences.');
      }
      setOverrides({});
      onStatus?.('Wishes preferences saved.', 'success');
      await onPreferencesSaved?.();
    } catch (err) {
      onStatus?.(err.message || 'Failed to save Wishes preferences.', 'error');
    } finally {
      setSavingPrefs(false);
    }
  };

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = Array.isArray(logs) ? logs : [];
    if (!q) return list;
    return list.filter(
      (log) =>
        (log.client_name || '').toLowerCase().includes(q) ||
        (log.recipient_email || '').toLowerCase().includes(q) ||
        (log.occasion || '').toLowerCase().includes(q) ||
        (log.sender_email || '').toLowerCase().includes(q) ||
        (log.source_type || '').toLowerCase().includes(q) ||
        (log.status || '').toLowerCase().includes(q) ||
        (log.error_message || '').toLowerCase().includes(q)
    );
  }, [logs, searchQuery]);

  const formatDate = (isoString) => {
    if (!isoString) return '—';
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const getSourceLabel = (src) => {
    if (src === 'milestone') return 'Milestone';
    if (src === 'campaign') return 'Campaign';
    return 'Quick';
  };

  return (
    <div className="animate-fade-in">
      {/* PREFERENCES FORM */}
      <form className="glass-panel no-pop mb-2" style={{ padding: '1.5rem' }} onSubmit={handleSavePrefs}>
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
            <h3 style={{ marginBottom: '0.25rem' }}>Wishes &amp; Scheduler Preferences</h3>
            <p className="text-muted" style={{ fontSize: '0.82rem' }}>
              Control automation timing, safety prompts, pacing delays, and daily sending caps.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            {isDirty && (
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setOverrides({})}
                disabled={savingPrefs}
              >
                Discard Edits
              </button>
            )}
            <button
              type="submit"
              className={`save-state-btn ${isDirty ? 'is-dirty' : 'is-clean'}`}
              style={{ padding: '0.6rem 1.25rem' }}
              disabled={savingPrefs || !isDirty}
            >
              {savingPrefs ? (
                'Saving...'
              ) : isDirty ? (
                <>
                  <span className="dirty-dot" aria-hidden="true" />
                  Save Preferences
                </>
              ) : (
                '✓ Saved'
              )}
            </button>
          </div>
        </div>

        <div className="toggle-row">
          <div>
            <p style={{ fontWeight: 500, color: 'var(--text-light)', marginBottom: '0.2rem' }}>
              Enable Wishes &amp; Occasion Automation
            </p>
            <p className="text-muted" style={{ fontSize: '0.8rem' }}>
              Evaluate scheduled campaigns and birthday/anniversary rules in the background.
            </p>
          </div>
          <label className="toggle-switch">
            <input
              type="checkbox"
              checked={Boolean(prefs.wishes_enabled)}
              onChange={(e) => updatePref('wishes_enabled', e.target.checked)}
            />
            <span className="toggle-slider" />
          </label>
        </div>

        <div className="toggle-row" style={{ borderTop: '1px solid var(--border-subtle)' }}>
          <div>
            <p style={{ fontWeight: 500, color: 'var(--text-light)', marginBottom: '0.2rem' }}>
              Always prompt before scheduled sends
            </p>
            <p className="text-muted" style={{ fontSize: '0.8rem' }}>
              Require manual review in the Due Queue even when a rule or campaign is set to Auto.
            </p>
          </div>
          <label className="toggle-switch">
            <input
              type="checkbox"
              checked={Boolean(prefs.wishes_always_prompt_scheduled)}
              onChange={(e) => updatePref('wishes_always_prompt_scheduled', e.target.checked)}
            />
            <span className="toggle-slider" />
          </label>
        </div>

        <div className="toggle-row" style={{ borderTop: '1px solid var(--border-subtle)', marginBottom: '1rem' }}>
          <div>
            <p style={{ fontWeight: 500, color: 'var(--text-light)', marginBottom: '0.2rem' }}>
              Include CC by default
            </p>
            <p className="text-muted" style={{ fontSize: '0.8rem' }}>
              Pre-select &quot;Include CC&quot; in Quick One-Off Wishes and new Campaigns.
            </p>
          </div>
          <label className="toggle-switch">
            <input
              type="checkbox"
              checked={Boolean(prefs.wishes_include_cc_default)}
              onChange={(e) => updatePref('wishes_include_cc_default', e.target.checked)}
            />
            <span className="toggle-slider" />
          </label>
        </div>

        <div className="grid-2">
          <div className="form-group">
            <label htmlFor="pref-send-hour">Preferred Send Hour (0–23)</label>
            <input
              id="pref-send-hour"
              type="number"
              min="0"
              max="23"
              value={prefs.wishes_send_hour}
              onChange={(e) => updatePref('wishes_send_hour', e.target.value)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="pref-grace-days">Missed-Day Grace Window (0–14 days)</label>
            <input
              id="pref-grace-days"
              type="number"
              min="0"
              max="14"
              value={prefs.wishes_grace_days}
              onChange={(e) => updatePref('wishes_grace_days', e.target.value)}
            />
          </div>

          <div className="form-group" style={{ marginBottom: 0 }}>
            <label htmlFor="pref-batch-delay">Batch Delay Between Emails (0–30 sec)</label>
            <input
              id="pref-batch-delay"
              type="number"
              min="0"
              max="30"
              value={prefs.wishes_batch_delay_seconds}
              onChange={(e) => updatePref('wishes_batch_delay_seconds', e.target.value)}
            />
          </div>

          <div className="form-group" style={{ marginBottom: 0 }}>
            <label htmlFor="pref-daily-cap">Daily Email Cap Per Sender (1–500)</label>
            <input
              id="pref-daily-cap"
              type="number"
              min="1"
              max="500"
              value={prefs.wishes_daily_cap}
              onChange={(e) => updatePref('wishes_daily_cap', e.target.value)}
            />
          </div>
        </div>
      </form>

      {/* SEND LOG TABLE */}
      <div className="glass-panel no-pop" style={{ padding: '1.5rem' }}>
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
            <h3 style={{ marginBottom: '0.25rem' }}>Wish Send Logs</h3>
            <p className="text-muted" style={{ fontSize: '0.82rem' }}>
              Idempotent annual audit log across quick wishes, campaigns, and personal milestones.
            </p>
          </div>
          <button
            type="button"
            className="secondary-btn"
            disabled={logsLoading}
            onClick={() => onReloadLogs?.(sourceFilter)}
          >
            {logsLoading ? '⏳ Refreshing...' : '🔄 Refresh Logs'}
          </button>
        </div>

        <div className="registry-toolbar" style={{ flexWrap: 'wrap' }}>
          <div className="wishes-subnav" style={{ marginBottom: 0 }}>
            {SOURCE_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                className={`wishes-subnav-btn ${sourceFilter === f.id ? 'active' : ''}`}
                onClick={() => onChangeSourceFilter?.(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="registry-search-wrap">
            <span className="search-icon" aria-hidden="true">🔍</span>
            <input
              type="text"
              className="registry-search"
              placeholder="Search client, email, occasion, or status..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search wish logs"
            />
            {searchQuery && (
              <button
                type="button"
                className="search-clear"
                aria-label="Clear log search"
                onClick={() => setSearchQuery('')}
              >
                ✖
              </button>
            )}
          </div>
        </div>

        <div className="registry-stats">
          <span className="stat-chip accent">Showing: {filteredLogs.length}</span>
          {searchQuery && <span className="stat-chip">Total Loaded: {logs.length}</span>}
        </div>

        <div className="registry-table-wrap">
          <table className="registry-table" style={{ minWidth: '820px' }}>
            <thead>
              <tr>
                <th>Sent At</th>
                <th>Client</th>
                <th>Source</th>
                <th>Occasion</th>
                <th>Sender</th>
                <th>Status</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan="7" className="registry-cell text-muted" style={{ textAlign: 'center', padding: '2.5rem' }}>
                    {logs.length === 0 ? 'No wish send logs recorded yet.' : 'No logs match your search.'}
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => {
                  const isFailed = (log.status || '').toLowerCase() === 'failed';
                  return (
                    <tr key={log.id} className="registry-row">
                      <td className="registry-cell date-cell">{formatDate(log.sent_at)}</td>
                      <td className="registry-cell">
                        <div style={{ fontWeight: 500 }}>{log.client_name || '—'}</div>
                        <div className="text-muted" style={{ fontSize: '0.75rem' }}>
                          {log.recipient_email}
                        </div>
                      </td>
                      <td className="registry-cell">
                        <span className="stat-chip">{getSourceLabel(log.source_type)}</span>
                      </td>
                      <td className="registry-cell">
                        {log.occasion || '—'}{' '}
                        {log.send_year && (
                          <span className="text-muted" style={{ fontSize: '0.75rem' }}>
                            ({log.send_year})
                          </span>
                        )}
                      </td>
                      <td className="registry-cell text-muted">{log.sender_email || '—'}</td>
                      <td className="registry-cell">
                        <span className={`stat-chip ${isFailed ? 'status-badge--danger' : 'status-badge--success'}`}>
                          {isFailed ? 'Failed' : 'Sent'}
                        </span>
                      </td>
                      <td className="registry-cell">
                        {log.error_message ? (
                          <span className="status-text-danger" style={{ fontSize: '0.8rem' }}>
                            {log.error_message}
                          </span>
                        ) : (
                          <span className="text-muted" style={{ fontSize: '0.8rem' }}>
                            {log.cc_email ? `CC: ${log.cc_email}` : 'Delivered'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
