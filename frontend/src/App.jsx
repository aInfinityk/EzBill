import { useState } from 'react';
import BillSender from './components/BillSender';
import PDFSplitter from './components/PDFSplitter';
import Settings from './components/Settings';
import TaskMonitor from './components/TaskMonitor';

function App() {
  const [activeTab, setActiveTab] = useState('send'); // 'send', 'split', 'settings'

  return (
    <div className="app-container">
      {/* Sidebar Navigation */}
      <nav className="sidebar">
        <div className="logo">
          ⚡ TallySender
        </div>
        
        <div className="nav-links mt-2">
          <button 
            className={`nav-btn ${activeTab === 'send' ? 'active' : ''}`}
            onClick={() => setActiveTab('send')}
          >
            📨 Send Bills
          </button>
          <button 
            className={`nav-btn ${activeTab === 'split' ? 'active' : ''}`}
            onClick={() => setActiveTab('split')}
          >
            📄 Split PDF
          </button>
          <button 
            className={`nav-btn ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => setActiveTab('settings')}
          >
            ⚙️ Settings
          </button>
        </div>
      </nav>

      {/* Main Content Area */}
      <main className="main-content">
        <div className="glass-panel" style={{ padding: '2rem', minHeight: '80vh' }}>
          {activeTab === 'send' && <BillSender />}
          {activeTab === 'split' && <PDFSplitter />}
          {activeTab === 'settings' && <Settings />}
        </div>
      </main>

      <TaskMonitor />
    </div>
  );
}

export default App;
