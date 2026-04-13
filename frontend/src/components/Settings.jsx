import { useState, useEffect } from 'react';

const API_BASE = '/api';

export default function Settings() {
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saveStatus, setSaveStatus] = useState(null);

  useEffect(() => {
    fetch(`${API_BASE}/settings`)
      .then(res => res.json())
      .then(data => {
        setSettings(data);
        setLoading(false);
      })
      .catch(err => {
        console.error("Failed to load settings:", err);
        setLoading(false);
      });
  }, []);

  const handleSave = async () => {
    try {
      setSaveStatus('Saving...');
      const res = await fetch(`${API_BASE}/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings)
      });
      const data = await res.json();
      if(data.status === 'success') {
        setSaveStatus('Success! Settings saved. ✅');
        setTimeout(() => setSaveStatus(null), 3000);
      }
    } catch(err) {
      setSaveStatus('Error: Failed to save. ❌');
    }
  };

  const handleTestConnection = async (senderId) => {
    setSaveStatus('Testing account connection... ⏳');
    try {
      const resp = await fetch(`${API_BASE}/test-connection`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sender_id: senderId })
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.detail || 'Connection failed');
      setSaveStatus(`Success: ${data.message} ✅`);
    } catch (err) {
      setSaveStatus(`Connection Error: ${err.message} ❌`);
    }
    setTimeout(() => setSaveStatus(null), 5000);
  };

  const updateNestedSetting = (category, index, field, value) => {
    const newSettings = {...settings};
    newSettings[category][index][field] = value;
    setSettings(newSettings);
  };

  const addNode = (category, template) => {
    const newSettings = {...settings};
    newSettings[category].push({ ...template, id: category.slice(0, -1) + Date.now() });
    setSettings(newSettings);
  };

  const removeNode = (category, index) => {
    const newSettings = {...settings};
    newSettings[category].splice(index, 1);
    setSettings(newSettings);
  };

  if (loading) return <div className="animate-fade-in text-muted">Loading settings...</div>;
  if (!settings) return <div className="animate-fade-in text-muted">API Error. Check console.</div>;

  return (
    <div className="animate-fade-in">
      <div className="page-header">
        <h1 className="page-title">Configuration</h1>
        <p className="page-subtitle">Manage sender accounts and email templates.</p>
      </div>

      {saveStatus && (
        <div className={saveStatus.includes('Error') ? "alert-error" : "alert-success"}>
          {saveStatus}
        </div>
      )}

      <h3 className="mb-2">Global Settings</h3>
      <div className="form-group mt-2">
        <label>PDF Output Save Path (Default is Downloads)</label>
        <input 
          type="text" 
          value={settings.save_path || ""} 
          onChange={(e) => setSettings({...settings, save_path: e.target.value})}
          placeholder="e.g. D:\Tally\Invoices"
        />
        <small className="text-muted">The app will Drop and Select the ZIP file in this folder.</small>
      </div>

      <hr style={{ borderColor: 'rgba(255,255,255,0.1)', margin: '2rem 0' }} />

      {/* Senders */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
        <h3>Sender Accounts</h3>
        <button className="secondary-btn" onClick={() => addNode('senders', { email: '', app_password: '', company_name: '' })}>+ Add Account</button>
      </div>
      <div className="grid-2">
        {settings.senders.map((sender, index) => (
          <div key={sender.id} className="glass-panel" style={{ padding: '1.5rem', position: 'relative' }}>
            <button className="icon-btn" style={{ position: 'absolute', top: '1rem', right: '1rem' }} onClick={() => removeNode('senders', index)}>❌</button>
            <h4 className="mb-2">Account {index + 1}</h4>
            <div className="form-group">
              <label>Company Display Name</label>
              <input type="text" value={sender.company_name || ""} placeholder="Ex. Rajani & Co." onChange={(e) => updateNestedSetting('senders', index, 'company_name', e.target.value)} />
            </div>
            <div className="form-group">
              <label>Email Address</label>
              <input type="email" value={sender.email} onChange={(e) => updateNestedSetting('senders', index, 'email', e.target.value)} />
            </div>
            <div className="form-group">
              <label>App Password</label>
              <input type="password" value={sender.app_password} onChange={(e) => updateNestedSetting('senders', index, 'app_password', e.target.value)} />
            </div>
            <div className="mt-2">
              <button 
                type="button" 
                className="secondary-btn" 
                style={{ fontSize: '0.75rem', padding: '0.4rem 0.8rem' }}
                onClick={() => handleTestConnection(sender.id)}
              >
                🔌 Test Connection
              </button>
            </div>
          </div>
        ))}
      </div>

      <hr style={{ borderColor: 'rgba(255,255,255,0.1)', margin: '2rem 0' }} />

      {/* Bill Types */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
        <h3>Bill Templates</h3>
        <button className="secondary-btn" onClick={() => addNode('bill_types', { name: 'New Template', subject: '', body: '' })}>+ Add Template</button>
      </div>
      <div className="grid-2">
        {settings.bill_types.map((bt, index) => (
          <div key={bt.id} className="glass-panel" style={{ padding: '1.5rem', position: 'relative' }}>
            <button className="icon-btn" style={{ position: 'absolute', top: '1rem', right: '1rem' }} onClick={() => removeNode('bill_types', index)}>❌</button>
            <h4 className="mb-2">Template: {bt.name}</h4>
            <div className="form-group">
              <label>Name</label>
              <input type="text" value={bt.name} onChange={(e) => updateNestedSetting('bill_types', index, 'name', e.target.value)} />
            </div>
            <div className="form-group">
              <label>Email Subject</label>
              <input type="text" value={bt.subject} onChange={(e) => updateNestedSetting('bill_types', index, 'subject', e.target.value)} />
              <small className="text-muted">Placeholders: {'{company}, {name}'}</small>
            </div>
            <div className="form-group">
              <label>Body Content</label>
              <textarea rows="5" value={bt.body} onChange={(e) => updateNestedSetting('bill_types', index, 'body', e.target.value)} />
            </div>
          </div>
        ))}
      </div>

      <div className="mt-2" style={{ textAlign: 'right' }}>
        <button className="primary-btn pulse" onClick={handleSave} style={{ width: 'auto' }}>
          💾 Save Configuration
        </button>
      </div>
    </div>
  );
}
