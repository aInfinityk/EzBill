// Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
import { useState, useEffect } from 'react';
import BillSender from './components/BillSender';
import PDFSplitter from './components/PDFSplitter';
import Settings from './components/Settings';
import TaskMonitor from './components/TaskMonitor';
import StatusToast from './components/StatusToast';
import CustomerRegistry from './components/CustomerRegistry';
import History from './components/History';

const API_BASE = '/api';

function App() {
  const [activeTab, setActiveTab] = useState('send');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [status, setStatus] = useState(null);
  const [settings, setSettings] = useState(null);
  const [isAppLoaded, setIsAppLoaded] = useState(false);
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') || 'dark');
  const [logoClicks, setLogoClicks] = useState(0);
  const [showEgg, setShowEgg] = useState(false);

  // Apply theme to document root
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
  }, [theme]);

  const toggleTheme = () => setTheme(prev => prev === 'dark' ? 'light' : 'dark');

  const fetchSettings = () => {
    fetch(`${API_BASE}/settings`)
      .then(res => res.json())
      .then(data => {
        // Migration logic for data structure safety
        if (!data.master_bill_types) data.master_bill_types = data.bill_types || [];
        data.senders = data.senders.map(s => ({
            ...s,
            assigned_template_ids: s.assigned_template_ids || []
        }));
        setSettings(data);
      })
      .catch(err => console.error("Critical: Failed to sync system configuration.", err))
      .finally(() => {
        // Ensure a minimal splash time to avoid flash of unstyled content
        setTimeout(() => setIsAppLoaded(true), 400);
      });
  };

  useEffect(() => {
    fetchSettings();
  }, []);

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

  const triggerStatus = (message, type = 'loading') => {
    setStatus({ message, type });
  };

  const clearStatus = () => setStatus(null);

  if (!isAppLoaded) {
    return (
      <div style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        height: '100vh', width: '100vw', background: 'var(--bg-darker)', color: 'var(--primary)',
        fontFamily: "'Inter', sans-serif"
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
            <span style={{ display: 'inline-block', animation: 'fadeInDown 0.4s ease', color: 'var(--primary)', textShadow: '0 0 12px var(--primary)', whiteSpace: 'nowrap', fontSize: '1.2rem' }}>Made by aInfinityk</span>
          ) : (
            <span>{sidebarCollapsed ? 'E' : 'EzBill'}</span>
          )}
        </div>

        <button className="theme-toggle" onClick={toggleTheme} title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}>
          {theme === 'dark' ? '☀️' : '🌙'}
        </button>
        
        <div className="collapse-toggle" onClick={() => setSidebarCollapsed(!sidebarCollapsed)}>
          {sidebarCollapsed ? '→' : '←'}
        </div>

        <nav className="nav-links">
          <button 
            className={`nav-btn ${activeTab === 'send' ? 'active' : ''}`}
            onClick={() => setActiveTab('send')}
          >
            <span>✉️</span>
            <span className="nav-label">Dispatch</span>
          </button>
          
          <button 
            className={`nav-btn ${activeTab === 'registry' ? 'active' : ''}`}
            onClick={() => setActiveTab('registry')}
          >
            <span>📋</span>
            <span className="nav-label">Registry</span>
          </button>

          <button 
            className={`nav-btn ${activeTab === 'split' ? 'active' : ''}`}
            onClick={() => setActiveTab('split')}
          >
            <span>🛠️</span>
            <span className="nav-label">PDF Studio</span>
          </button>
          
          <button 
            className={`nav-btn ${activeTab === 'history' ? 'active' : ''}`}
            onClick={() => setActiveTab('history')}
          >
            <span>📜</span>
            <span className="nav-label">History</span>
          </button>
          
          <button 
            className={`nav-btn ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => setActiveTab('settings')}
          >
            <span>⚙️</span>
            <span className="nav-label">Settings</span>
          </button>
        </nav>
      </aside>

      <main className="main-content">
        {/* We use CSS display to keep tabs mounted and preserve their state */}
        <div style={{ display: activeTab === 'send' ? 'block' : 'none' }}>
          <BillSender settings={settings} onStatus={triggerStatus} isActive={activeTab === 'send'} />
        </div>

        <div style={{ display: activeTab === 'registry' ? 'block' : 'none' }}>
          <CustomerRegistry settings={settings} onStatus={triggerStatus} isActive={activeTab === 'registry'} />
        </div>
        
        <div style={{ display: activeTab === 'split' ? 'block' : 'none' }}>
          <PDFSplitter settings={settings} onStatus={triggerStatus} />
        </div>
        
        <div style={{ display: activeTab === 'history' ? 'block' : 'none' }}>
          <History onStatus={triggerStatus} isActive={activeTab === 'history'} />
        </div>
        
        <div style={{ display: activeTab === 'settings' ? 'block' : 'none' }}>
          <Settings settings={settings} onStatus={triggerStatus} onRefresh={fetchSettings} />
        </div>
        
        <TaskMonitor />
      </main>
    </div>
  );
}

export default App;
