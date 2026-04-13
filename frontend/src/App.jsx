import { useState } from 'react';
import BillSender from './components/BillSender';
import PDFSplitter from './components/PDFSplitter';
import Settings from './components/Settings';
import TaskMonitor from './components/TaskMonitor';

function App() {
  const [activeTab, setActiveTab] = useState('send'); // 'send', 'split', 'settings'
  const [isCollapsed, setIsCollapsed] = useState(false);

  return (
    <div className="app-container">
      {/* Sidebar Navigation */}
      <nav className={`sidebar ${isCollapsed ? 'collapsed' : ''}`}>
        <div className="collapse-toggle" onClick={() => setIsCollapsed(!isCollapsed)}>
          {isCollapsed ? '»' : '«'}
        </div>

        <div className="logo">
          <span>⚡ TallySender</span>
          {isCollapsed && <span>⚡</span>}
        </div>
        
        <div className="nav-links mt-2">
          <button 
            className={`nav-btn ${activeTab === 'send' ? 'active' : ''}`}
            onClick={() => setActiveTab('send')}
            title="Send Bills"
          >
            <i>📨</i>
            <span>Send Bills</span>
          </button>
          <button 
            className={`nav-btn ${activeTab === 'split' ? 'active' : ''}`}
            onClick={() => setActiveTab('split')}
            title="Split PDF"
          >
            <i>📄</i>
            <span>Split PDF</span>
          </button>
          <button 
            className={`nav-btn ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => setActiveTab('settings')}
            title="Settings"
          >
            <i>⚙️</i>
            <span>Settings</span>
          </button>
        </div>
      </nav>

      {/* Main Content Area */}
      <main className="main-content">
        <div className="glass-panel" style={{ padding: '2rem', minHeight: '80vh' }}>
          <div style={{ display: activeTab === 'send' ? 'block' : 'none' }}>
            <BillSender />
          </div>
          <div style={{ display: activeTab === 'split' ? 'block' : 'none' }}>
            <PDFSplitter />
          </div>
          <div style={{ display: activeTab === 'settings' ? 'block' : 'none' }}>
            <Settings />
          </div>
        </div>
      </main>

      {/* Global Task Monitoring Panel */}
      <TaskMonitor />
    </div>
  );
}

export default App;
