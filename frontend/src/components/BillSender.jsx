import { useState, useEffect, useRef } from 'react';

const API_BASE = '/api';

export default function BillSender() {
  const [settings, setSettings] = useState(null);
  const [files, setFiles] = useState([]);
  
  // Form state
  const [senderId, setSenderId] = useState('');
  const [receiverEmail, setReceiverEmail] = useState('');
  const [receiverName, setReceiverName] = useState('');
  const [ccEmail, setCcEmail] = useState('');
  const [billTypeId, setBillTypeId] = useState('');
  const [phone, setPhone] = useState('');
  
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    fetch(`${API_BASE}/settings`)
      .then(res => res.json())
      .then(data => {
        setSettings(data);
        if(data.senders?.length > 0) setSenderId(data.senders[0].id);
        if(data.bill_types?.length > 0) setBillTypeId(data.bill_types[0].id);
      })
      .catch(err => console.error("Failed to load settings:", err));
  }, []);

  const addFiles = (newFiles) => {
    const pdfs = Array.from(newFiles).filter(f => f.type === 'application/pdf');
    if (pdfs.length > 0) {
      setFiles(prev => [...prev, ...pdfs]);
      setStatus('');
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.currentTarget.classList.remove('active');
    if (e.dataTransfer.files) addFiles(e.dataTransfer.files);
  };

  const handleFileChange = (e) => {
    if (e.target.files) addFiles(e.target.files);
  };
  
  const removeFile = (idx) => setFiles(prev => prev.filter((_, i) => i !== idx));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (files.length === 0) {
      setStatus('Error: Please select at least one PDF file.');
      return;
    }

    setLoading(true);
    setStatus('Sending Email...');

    const formData = new FormData();
    files.forEach(f => formData.append('files', f));
    formData.append('sender_id', senderId);
    formData.append('receiver_email', receiverEmail);
    formData.append('receiver_name', receiverName);
    formData.append('cc_email', ccEmail);
    formData.append('bill_type_id', billTypeId);
    formData.append('phone', phone);

    try {
      const res = await fetch(`${API_BASE}/send-bill`, { method: 'POST', body: formData });
      const data = await res.json();
      
      if (!res.ok) throw new Error(data.detail || "Failed to start task.");

      if (data.status === 'enqueued') {
        setStatus('Task started in background. Monitor progress in the bottom right.');
        setFiles([]); // Clear files for next bill
      } else {
        setStatus('Success! Email sent.');
        setFiles([]);
      }
    } catch (err) {
      console.error(err);
      setStatus(`Error: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleWhatsApp = (e) => {
    e.preventDefault();
    if (!phone || !receiverName) {
      setStatus('Error: Please enter Receiver Name and Phone for WhatsApp.');
      return;
    }
    const safePhone = phone.replace(/[^0-9]/g, '');
    
    // Find the selected sender to get their specific company name
    const selectedSender = settings?.senders?.find(s => s.id === senderId);
    const company = selectedSender?.company_name || "RAJANI & CO.";
    
    const msg = `Dear ${receiverName}, your invoice from ${company} has been sent to your email.`;
    const url = `https://wa.me/${safePhone}?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank');
  };

  const interpolate = (text) => {
    if (!text || !settings) return text;
    const selectedSender = settings.senders.find(s => s.id === senderId);
    const company = selectedSender?.company_name || "RAJANI & CO.";
    return text.replaceAll('{company}', company).replaceAll('{name}', receiverName || '[Name]');
  };

  if (!settings) return <div className="text-muted animate-fade-in">Loading...</div>;

  const currentSender = settings?.senders?.find(s => s.id === senderId);
  const currentCompany = currentSender?.company_name || "Tally Sender";
  const currentBillType = settings?.bill_types?.find(b => b.id === billTypeId);

  return (
    <div className="animate-fade-in">
      <div className="page-header">
        <h1 className="page-title">Send Bill - <span style={{ color: 'var(--primary)' }}>{currentCompany}</span></h1>
        <p className="page-subtitle">Configure the email and upload the invoice PDF as <strong>{currentCompany}</strong>.</p>
      </div>

      <div 
        className="drop-zone"
        onDragOver={(e) => { e.preventDefault(); e.currentTarget.classList.add('active'); }}
        onDragLeave={(e) => { e.preventDefault(); e.currentTarget.classList.remove('active'); }}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current.click()}
      >
        <div className="drop-icon">📤</div>
        {files.length > 0 ? (
          <div className="file-list" onClick={(e) => e.stopPropagation()}>
            <p className="mb-2 text-muted">{files.length} file(s) queued:</p>
            {files.map((f, i) => (
              <div key={i} className="file-item">
                <span className="file-info">📄 {f.name}</span>
                <button type="button" className="icon-btn" onClick={() => removeFile(i)}>❌</button>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-muted">Drag & Drop PDF Invoices here, or click to browse</p>
        )}
      </div>
      <input type="file" accept="application/pdf" multiple ref={fileInputRef} style={{ display: 'none' }} onChange={handleFileChange} />

      {status && (
        <div className={status.includes('Error') ? "alert-error" : "alert-success"}>
          {status}
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <div className="grid-2">
          <div>
            <div className="form-group">
              <label>Sender Account</label>
              <select value={senderId} onChange={e => setSenderId(e.target.value)} required>
                {settings.senders.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.company_name ? `${s.company_name} (${s.email})` : s.email}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label>Receiver Name</label>
              <input type="text" value={receiverName} onChange={e => setReceiverName(e.target.value)} required placeholder="Ex. John Doe" />
            </div>

            <div className="form-group">
              <label>Receiver Email</label>
              <input type="email" value={receiverEmail} onChange={e => setReceiverEmail(e.target.value)} required placeholder="Ex. john@example.com" />
            </div>

            <div className="form-group">
              <label>CC Email (optional)</label>
              <input type="text" value={ccEmail} onChange={e => setCcEmail(e.target.value)} placeholder="Ex. manager@example.com" />
            </div>
          </div>

          <div>
            <div className="form-group">
              <label>Bill Type (Template)</label>
              <select value={billTypeId} onChange={e => setBillTypeId(e.target.value)} required>
                {settings.bill_types.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>

            <div className="form-group">
              <label>Receiver Phone Number (for WhatsApp)</label>
              <input type="text" value={phone} onChange={e => setPhone(e.target.value)} placeholder="Ex. +91 9876543210" />
            </div>
          </div>
        </div>

        {/* Live Preview Panel */}
        {currentBillType && (
          <div className="preview-panel">
            <div className="preview-title">📧 Live Email Preview</div>
            <div className="preview-meta">
              <div className="preview-meta-row">
                <span className="preview-label">From:</span>
                <span className="preview-value">{currentCompany} &lt;{currentSender?.email}&gt;</span>
              </div>
              <div className="preview-meta-row">
                <span className="preview-label">Subject:</span>
                <span className="preview-value">{interpolate(currentBillType.subject)}</span>
              </div>
            </div>
            <div className="preview-content">
              {interpolate(currentBillType.body)}
            </div>
          </div>
        )}

        <div className="mt-2" style={{ display: 'flex', gap: '1rem', justifyContent: 'flex-end' }}>
          <button type="button" className="secondary-btn" onClick={handleWhatsApp}>💬 Send WhatsApp</button>
          <button type="submit" className="primary-btn pulse" disabled={loading}>
            {loading ? '🚀 Processing...' : '✉️ Send Mail'}
          </button>
        </div>
      </form>
    </div>
  );
}
