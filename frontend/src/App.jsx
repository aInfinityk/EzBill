// Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
import { Component, useState, useEffect, useCallback } from 'react';
import BillSender from './components/BillSender';
import PDFSplitter from './components/PDFSplitter';
import Settings from './components/Settings';
import TaskMonitor from './components/TaskMonitor';
import StatusToast from './components/StatusToast';
import CustomerRegistry from './components/CustomerRegistry';
import History from './components/History';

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
          <h3 style={{ color: '#f87171', marginBottom: '0.5rem' }}>Something went wrong in {this.props.tabName}</h3>
          <p className="text-muted" style={{ fontSize: '0.85rem', marginBottom: '1.25rem' }}>{this.state.errorMessage}</p>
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
    ? normalized.senders.map(s => ({
        ...s,
        assigned_template_ids: Array.isArray(s.assigned_template_ids) ? s.assigned_template_ids : []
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

  const toggleTheme = () => setTheme(prev => prev === 'dark' ? 'light' : 'dark');

  const selectTab = useCallback((tab) => {
    setActiveTab(tab);
    setVisitedTabs(prev => {
      if (prev.has(tab)) return prev;
      const next = new Set(prev);
      next.add(tab);
      return next;
    });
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
        return normalized;
      } catch (err) {
        lastErr = err;
        if (attempt < maxAttempts - 1) {
          await new Promise(resolve => setTimeout(resolve, Math.min(300 * (attempt + 1), 1000)));
        }
      } finally {
        clearTimeout(timeoutId);
      }
    }

    console.error("Critical: Failed to sync system configuration.", lastErr);
    setLoadError(lastErr?.message || 'Unable to connect to EzBill backend.');
    if (isInitial) setIsAppLoaded(true);
    return null;
  }, []);

  const patchSettings = useCallback(async (partialUpdates) => {
    // Optimistically update local state so UI responds instantly
    setSettings(prev => (prev ? normalizeSettings({ ...prev, ...partialUpdates }) : prev));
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
      console.error("Failed to patch settings:", err);
      return false;
    }
  }, []);

  useEffect(() => {
    fetchSettings(true);
  }, [fetchSettings]);

  useEffect(() => {
    if (showEgg) {
      const timer = setTimeout(() => setShowEgg(false), 3000);
      return () => clearTimeout(timer);
    }
  }, [showEgg]);

  const handleLogoClick = () => {
    setLogoClicks(prev => {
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
      <div style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        height: '100vh', width: '100vw', background: 'var(--bg-darker)', color: 'var(--primary)',
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
      }}>
        <div style={{
          width: '60px', height: '60px', border: '4px solid var(--glass-border)',
          borderTopColor: 'var(--primary)', borderRadius: '50%',
          animation: 'spin 1s linear infinite'
        }} />
        <h2 style={{ marginTop: '2rem', animation: 'pulse 2s infinite ease-in-out', fontWeight: 600, letterSpacing: '1px' }}>
          EzBill is Initializing...
        </h2>
        <style>
          {`
            @keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }
            @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }
          `}
        </style>
      </div>
    );
  }

  return (
    <div className="app-container">
      {status && <StatusToast status={status} onClear={clearStatus} />}

      <aside className={`sidebar ${sidebarCollapsed ? 'collapsed' : ''}`}>
        <div className="logo" onClick={handleLogoClick} style={{ cursor: 'pointer', userSelect: 'none' }}>
          {showEgg ? (
            <span className="easter-egg-text" style={{ display: 'inline-block', animation: 'fadeInDown 0.4s ease', color: 'var(--primary)', textShadow: '0 0 12px var(--primary)', whiteSpace: 'nowrap', fontSize: '1.2rem' }}>Made by aInfinityk</span>
          ) : (
            <span>{sidebarCollapsed ? 'E' : 'EzBill'}</span>
          )}
        </div>

        <button type="button" className="theme-toggle" onClick={toggleTheme} title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}>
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

        <nav className="nav-links">
          <button 
            type="button"
            className={`nav-btn ${activeTab === 'send' ? 'active' : ''}`}
            onClick={() => selectTab('send')}
          >
            <span>✉️</span>
            <span className="nav-label">Dispatch</span>
          </button>
          
          <button 
            type="button"
            className={`nav-btn ${activeTab === 'registry' ? 'active' : ''}`}
            onClick={() => selectTab('registry')}
          >
            <span>📋</span>
            <span className="nav-label">Registry</span>
          </button>

          <button 
            type="button"
            className={`nav-btn ${activeTab === 'split' ? 'active' : ''}`}
            onClick={() => selectTab('split')}
          >
            <span>🛠️</span>
            <span className="nav-label">PDF Studio</span>
          </button>
          
          <button 
            type="button"
            className={`nav-btn ${activeTab === 'history' ? 'active' : ''}`}
            onClick={() => selectTab('history')}
          >
            <span>📜</span>
            <span className="nav-label">History</span>
          </button>
          
          <button 
            type="button"
            className={`nav-btn ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => selectTab('settings')}
          >
            <span>⚙️</span>
            <span className="nav-label">Settings</span>
          </button>
        </nav>
      </aside>

      <main className="main-content">
        {loadError && !settings && (
          <div className="glass-panel no-pop" style={{ padding: '1.25rem', marginBottom: '1.25rem', borderColor: 'rgba(248, 113, 113, 0.4)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
            <div>
              <strong style={{ color: '#f87171' }}>Backend Connection Issue</strong>
              <p className="text-muted" style={{ fontSize: '0.82rem', marginTop: '0.2rem' }}>{loadError}</p>
            </div>
            <button type="button" className="secondary-btn" onClick={() => fetchSettings(false)}>Retry</button>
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
          <div style={{ display: activeTab === 'registry' ? 'block' : 'none' }}>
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
        
        {visitedTabs.has('history') && (
          <div style={{ display: activeTab === 'history' ? 'block' : 'none' }}>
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
