// Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
import { Component, useState, useEffect, useCallback } from 'react';
import BillSender from './components/BillSender';
import PDFSplitter from './components/PDFSplitter';
import Settings from './components/Settings';
import TaskMonitor from './components/TaskMonitor';
import StatusToast from './components/StatusToast';
import CustomerRegistry from './components/CustomerRegistry';
import History from './components/History';
import Wishes from './components/Wishes';

const API_BASE = '/api';

class TabErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, errorMessage: error?.message || 'Unexpected UI error' };
  }

  componentDidCatch(error, info) {
    console.error(`[ErrorBoundary:${this.props.tabName}]`, error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="glass-panel no-pop" style={{ padding: '2rem', textAlign: 'center', marginTop: '2rem' }}>
          <h3 className="status-text-danger" style={{ marginBottom: '0.5rem' }}>
            Something went wrong in {this.props.tabName}
          </h3>
          <p className="text-muted" style={{ fontSize: '0.85rem', marginBottom: '1.25rem' }}>
            {this.state.errorMessage}
          </p>
          <button
            type="button"
            className="primary-btn"
            style={{ width: 'auto', padding: '0.6rem 1.4rem' }}
            onClick={() => this.setState({ hasError: false, errorMessage: '' })}
          >
            Recover View
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function normalizeSettings(data) {
  if (!data || typeof data !== 'object') return null;
  const normalized = { ...data };
  if (!Array.isArray(normalized.master_bill_types)) {
    normalized.master_bill_types = Array.isArray(normalized.bill_types) ? normalized.bill_types : [];
  }
  normalized.senders = Array.isArray(normalized.senders)
    ? normalized.senders.map((s) => ({
        ...s,
        assigned_template_ids: Array.isArray(s.assigned_template_ids) ? s.assigned_template_ids : [],
      }))
    : [];
  return normalized;
}

function App() {
  const [activeTab, setActiveTab] = useState('send');
  const [visitedTabs, setVisitedTabs] = useState(() => new Set(['send']));
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [status, setStatus] = useState(null);
  const [settings, setSettings] = useState(null);
  const [dueCount, setDueCount] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [isAppLoaded, setIsAppLoaded] = useState(false);
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') || 'dark');
  const [, setLogoClicks] = useState(0);
  const [showEgg, setShowEgg] = useState(false);

  // Apply theme to document root
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  const selectTab = useCallback((tab) => {
    setActiveTab(tab);
    setVisitedTabs((prev) => {
      if (prev.has(tab)) return prev;
      const next = new Set(prev);
      next.add(tab);
      return next;
    });
  }, []);

  const fetchDueCount = useCallback(async (signal) => {
    try {
      const res = await fetch(`${API_BASE}/wishes/due`, signal ? { signal } : undefined);
      if (!res.ok) return;
      const data = await res.json();
      const count =
        typeof data?.count === 'number'
          ? data.count
          : Array.isArray(data?.items)
            ? data.items.length
            : 0;
      setDueCount(count);
    } catch (err) {
      if (err?.name !== 'AbortError') {
        console.error('Failed to fetch due wishes count:', err);
      }
    }
  }, []);

  const fetchSettings = useCallback(async (isInitial = false) => {
    const maxAttempts = isInitial ? 6 : 2;
    let lastErr = null;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);
      try {
        const res = await fetch(`${API_BASE}/settings`, { signal: controller.signal });
        if (!res.ok) throw new Error(`Server returned HTTP ${res.status}`);
        const data = await res.json();
        const normalized = normalizeSettings(data);
        if (!normalized) throw new Error('Invalid settings payload');
        setSettings(normalized);
        setLoadError('');
        if (isInitial) setIsAppLoaded(true);
        fetchDueCount();
        return normalized;
      } catch (err) {
        lastErr = err;
        if (attempt < maxAttempts - 1) {
          await new Promise((resolve) => setTimeout(resolve, Math.min(300 * (attempt + 1), 1000)));
        }
      } finally {
        clearTimeout(timeoutId);
      }
    }

    console.error('Critical: Failed to sync system configuration.', lastErr);
    setLoadError(lastErr?.message || 'Unable to connect to EzBill backend.');
    if (isInitial) setIsAppLoaded(true);
    return null;
  }, [fetchDueCount]);

  const patchSettings = useCallback(async (partialUpdates) => {
    setSettings((prev) => (prev ? normalizeSettings({ ...prev, ...partialUpdates }) : prev));
    try {
      const res = await fetch(`${API_BASE}/settings`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(partialUpdates),
      });
      if (!res.ok) throw new Error(`Failed to save setting (HTTP ${res.status})`);
      const data = await res.json();
      if (data.settings) {
        setSettings(normalizeSettings(data.settings));
      }
      return true;
    } catch (err) {
      console.error('Failed to patch settings:', err);
      return false;
    }
  }, []);

  useEffect(() => {
    fetchSettings(true);
  }, [fetchSettings]);

  useEffect(() => {
    const controller = new AbortController();
    fetchDueCount(controller.signal);
    const intervalId = setInterval(() => {
      fetchDueCount();
    }, 5 * 60 * 1000);
    return () => {
      controller.abort();
      clearInterval(intervalId);
    };
  }, [fetchDueCount]);

  useEffect(() => {
    if (showEgg) {
      const timer = setTimeout(() => setShowEgg(false), 3000);
      return () => clearTimeout(timer);
    }
  }, [showEgg]);

  const handleLogoClick = () => {
    setLogoClicks((prev) => {
      if (prev + 1 >= 7) {
        setShowEgg(true);
        return 0;
      }
      return prev + 1;
    });
  };

  const triggerStatus = useCallback((message, type = 'loading') => {
    setStatus({ message, type });
  }, []);

  const clearStatus = useCallback(() => setStatus(null), []);

  if (!isAppLoaded) {
    return (
      <div className="app-splash">
        <div className="app-splash-spinner" />
        <h2 className="app-splash-title">EzBill is Initializing...</h2>
      </div>
    );
  }

  return (
    <div className="app-container">
      {status && <StatusToast status={status} onClear={clearStatus} />}

      <aside className={`sidebar ${sidebarCollapsed ? 'collapsed' : ''}`}>
        <div className="logo" onClick={handleLogoClick} style={{ cursor: 'pointer', userSelect: 'none' }}>
          {sidebarCollapsed ? (
            <>
              <span className="logo-mark">E</span>
              {showEgg && <span className="easter-egg-text">Made by aInfinityk</span>}
            </>
          ) : showEgg ? (
            <span className="easter-egg-text">Made by aInfinityk</span>
          ) : (
            <span className="logo-mark">EzBill</span>
          )}
        </div>

        <button
          type="button"
          className="theme-toggle"
          onClick={toggleTheme}
          title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
        >
          {theme === 'dark' ? '☀️' : '🌙'}
        </button>

        <button
          type="button"
          className="collapse-toggle"
          onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
          aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {sidebarCollapsed ? '→' : '←'}
        </button>

        <nav className="nav-links" aria-label="Primary navigation">
          <button
            type="button"
            className={`nav-btn ${activeTab === 'send' ? 'active' : ''}`}
            onClick={() => selectTab('send')}
          >
            <span aria-hidden="true">✉️</span>
            <span className="nav-label">Dispatch</span>
          </button>

          <button
            type="button"
            className={`nav-btn ${activeTab === 'registry' ? 'active' : ''}`}
            onClick={() => selectTab('registry')}
          >
            <span aria-hidden="true">📋</span>
            <span className="nav-label">Registry</span>
          </button>

          <button
            type="button"
            className={`nav-btn ${activeTab === 'split' ? 'active' : ''}`}
            onClick={() => selectTab('split')}
          >
            <span aria-hidden="true">🛠️</span>
            <span className="nav-label">PDF Studio</span>
          </button>

          <button
            type="button"
            className={`nav-btn nav-btn--with-badge ${activeTab === 'wishes' ? 'active' : ''}`}
            onClick={() => selectTab('wishes')}
          >
            <span aria-hidden="true">🎉</span>
            <span className="nav-label">Wishes</span>
            {dueCount > 0 && <span className="nav-badge">{dueCount}</span>}
          </button>

          <button
            type="button"
            className={`nav-btn ${activeTab === 'history' ? 'active' : ''}`}
            onClick={() => selectTab('history')}
          >
            <span aria-hidden="true">📜</span>
            <span className="nav-label">History</span>
          </button>

          <button
            type="button"
            className={`nav-btn ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => selectTab('settings')}
          >
            <span aria-hidden="true">⚙️</span>
            <span className="nav-label">Settings</span>
          </button>
        </nav>
      </aside>

      <main className="main-content">
        {loadError && !settings && (
          <div
            className="glass-panel no-pop"
            style={{
              padding: '1.25rem',
              marginBottom: '1.25rem',
              borderColor: 'var(--status-danger-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '1rem',
            }}
          >
            <div>
              <strong className="status-text-danger">Backend Connection Issue</strong>
              <p className="text-muted" style={{ fontSize: '0.82rem', marginTop: '0.2rem' }}>
                {loadError}
              </p>
            </div>
            <button type="button" className="secondary-btn" onClick={() => fetchSettings(false)}>
              Retry
            </button>
          </div>
        )}

        {/* Lazy-mount each tab on first visit, then keep mounted to preserve in-progress state */}
        {visitedTabs.has('send') && (
          <div style={{ display: activeTab === 'send' ? 'block' : 'none' }}>
            <TabErrorBoundary tabName="Dispatch">
              <BillSender settings={settings} onStatus={triggerStatus} isActive={activeTab === 'send'} />
            </TabErrorBoundary>
          </div>
        )}

        {visitedTabs.has('registry') && (
          <div className="wide-page" style={{ display: activeTab === 'registry' ? 'block' : 'none' }}>
            <TabErrorBoundary tabName="Registry">
              <CustomerRegistry onStatus={triggerStatus} isActive={activeTab === 'registry'} />
            </TabErrorBoundary>
          </div>
        )}

        {visitedTabs.has('split') && (
          <div style={{ display: activeTab === 'split' ? 'block' : 'none' }}>
            <TabErrorBoundary tabName="Document Studio">
              <PDFSplitter settings={settings} onStatus={triggerStatus} onPatchSettings={patchSettings} />
            </TabErrorBoundary>
          </div>
        )}

        {visitedTabs.has('wishes') && (
          <div style={{ display: activeTab === 'wishes' ? 'block' : 'none' }}>
            <TabErrorBoundary tabName="Wishes">
              <Wishes
                settings={settings}
                onStatus={triggerStatus}
                onPatchSettings={patchSettings}
                onDueCountChange={setDueCount}
                isActive={activeTab === 'wishes'}
              />
            </TabErrorBoundary>
          </div>
        )}

        {visitedTabs.has('history') && (
          <div className="wide-page" style={{ display: activeTab === 'history' ? 'block' : 'none' }}>
            <TabErrorBoundary tabName="History">
              <History onStatus={triggerStatus} isActive={activeTab === 'history'} />
            </TabErrorBoundary>
          </div>
        )}

        {visitedTabs.has('settings') && (
          <div style={{ display: activeTab === 'settings' ? 'block' : 'none' }}>
            <TabErrorBoundary tabName="Settings">
              <Settings settings={settings} onStatus={triggerStatus} onRefresh={() => fetchSettings(false)} />
            </TabErrorBoundary>
          </div>
        )}

        <TaskMonitor />
      </main>
    </div>
  );
}

export default App;
