import { useState, useEffect } from 'react';

export default function Settings() {
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saveStatus, setSaveStatus] = useState(null);
  const [savePath, setSavePath] = useState("");

  useEffect(() => {
    fetch('http://127.0.0.1:8000/api/settings')
      .then(res => res.json())
      .then(data => {
        setSettings(data);
        setSavePath(data.save_path || "");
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
      const res = await fetch('http://127.0.0.1:8000/api/settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(settings)
      });
      const data = await res.json();
      if(data.status === 'success') {
        setSaveStatus('Saved successfully!');
        setTimeout(() => setSaveStatus(null), 3000);
      }
    } catch(err) {
      setSaveStatus('Failed to save.');
    }
  };

  const handleSenderChange = (index, field, value) => {
    const newSettings = {...settings};
    newSettings.senders[index][field] = value;
    setSettings(newSettings);
  };

  const handleBillTypeChange = (index, field, value) => {
    const newSettings = {...settings};
    newSettings.bill_types[index][field] = value;
    setSettings(newSettings);
  };

  const addSender = () => {
    const newSettings = {...settings};
    newSettings.senders.push({
      id: "sender" + Date.now(), 
      email: "", 
      app_password: ""
    });
    setSettings(newSettings);
  };

  const removeSender = (index) => {
    const newSettings = {...settings};
    newSettings.senders.splice(index, 1);
    setSettings(newSettings);
  };

  const addBillType = () => {
    const newSettings = {...settings};
    newSettings.bill_types.push({
      id: "template" + Date.now(),
      name: "New Template",
      subject: "",
      body: ""
    });
    setSettings(newSettings);
  };

  const removeBillType = (index) => {
    const newSettings = {...settings};
    newSettings.bill_types.splice(index, 1);
    setSettings(newSettings);
  };

  if (loading) return <div className="animate-fade-in text-muted">Loading settings...</div>;
  if (!settings) return <div className="animate-fade-in text-muted">Failed to load API.</div>;

  return (
    <div className="animate-fade-in">
      <div className="page-header">
        <h1 className="page-title">Configuration</h1>
        <p className="page-subtitle">Manage sender accounts and email templates.</p>
      </div>

      {saveStatus && (
        <div className={saveStatus.includes('success') ? "alert-success" : "alert-error"}>
          {saveStatus}
        </div>
      )}

      {/* Global Settings */}
      <h3 className="mb-2">Global Settings</h3>
      <div className="form-group">
        <label>Company Name</label>
        <input 
          type="text" 
          value={settings.company_name} 
          onChange={(e) => setSettings({...settings, company_name: e.target.value})}
        />
      </div>
      <div className="form-group" style={{ marginTop: '1rem' }}>
        <label>PDF Output Save Path (Leave blank to save to your local Downloads folder)</label>
        <input 
          type="text" 
          value={settings.save_path || ""} 
          onChange={(e) => setSettings({...settings, save_path: e.target.value})}
          placeholder="e.g. D:\Tally\Exported Invoices"
        />
        <small style={{ color: 'var(--text-muted)' }}>The server will automatically zip and drop your files into this Windows folder.</small>
      </div>

      <hr style={{ borderColor: 'rgba(255,255,255,0.1)', margin: '2rem 0' }} />

      {/* Senders */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
        <h3>Sender Accounts</h3>
        <button onClick={addSender} style={{ background: 'transparent', border: '1px solid var(--primary)', color: 'var(--primary)', padding: '0.4rem 1rem', borderRadius: '4px', cursor: 'pointer' }}>+ Add Account</button>
      </div>
      <div className="grid-2">
        {settings.senders.map((sender, index) => (
          <div key={sender.id} style={{ background: 'rgba(0,0,0,0.2)', padding: '1.5rem', borderRadius: '12px', position: 'relative' }}>
            <button onClick={() => removeSender(index)} style={{ position: 'absolute', top: '1rem', right: '1rem', background: 'transparent', border: 'none', color: '#f87171', cursor: 'pointer', fontSize: '1.2rem' }}>❌</button>
            <h4 style={{ marginBottom: '1rem' }}>Account {index + 1}</h4>
            <div className="form-group">
              <label>Email Address</label>
              <input 
                type="email" 
                value={sender.email}
                onChange={(e) => handleSenderChange(index, 'email', e.target.value)}
              />
            </div>
            <div className="form-group">
              <label>App Password</label>
              <input 
                type="password" 
                value={sender.app_password}
                onChange={(e) => handleSenderChange(index, 'app_password', e.target.value)}
              />
            </div>
          </div>
        ))}
      </div>

      <hr style={{ borderColor: 'rgba(255,255,255,0.1)', margin: '2rem 0' }} />

      {/* Bill Types */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
        <h3>Bill Templates</h3>
        <button onClick={addBillType} style={{ background: 'transparent', border: '1px solid var(--primary)', color: 'var(--primary)', padding: '0.4rem 1rem', borderRadius: '4px', cursor: 'pointer' }}>+ Add Template</button>
      </div>
      <div className="grid-2">
        {settings.bill_types.map((bt, index) => (
          <div key={bt.id} style={{ background: 'rgba(0,0,0,0.2)', padding: '1.5rem', borderRadius: '12px', position: 'relative' }}>
            <button onClick={() => removeBillType(index)} style={{ position: 'absolute', top: '1rem', right: '1rem', background: 'transparent', border: 'none', color: '#f87171', cursor: 'pointer', fontSize: '1.2rem' }}>❌</button>
            <h4 style={{ marginBottom: '1rem' }}>Template: {bt.name}</h4>
            <div className="form-group">
              <label>Name</label>
              <input 
                type="text" 
                value={bt.name}
                onChange={(e) => handleBillTypeChange(index, 'name', e.target.value)}
              />
            </div>
            <div className="form-group">
              <label>Email Subject</label>
              <input 
                type="text" 
                value={bt.subject}
                onChange={(e) => handleBillTypeChange(index, 'subject', e.target.value)}
              />
              <small style={{ color: 'var(--text-muted)' }}>Placeholders: {'{company}, {name}'}</small>
            </div>
            <div className="form-group">
              <label>Email Body</label>
              <textarea 
                rows="5"
                value={bt.body}
                onChange={(e) => handleBillTypeChange(index, 'body', e.target.value)}
              />
            </div>
          </div>
        ))}
      </div>

      <div className="mt-2" style={{ textAlign: 'right' }}>
        <button className="primary-btn" onClick={handleSave} style={{ width: 'auto' }}>
          💾 Save Configuration
        </button>
      </div>

    </div>
  );
}
