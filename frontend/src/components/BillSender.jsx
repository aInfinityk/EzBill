import { useState, useEffect, useRef } from 'react';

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
    fetch('http://127.0.0.1:8000/api/settings')
      .then(res => res.json())
      .then(data => {
        setSettings(data);
        if(data.senders && data.senders.length > 0) setSenderId(data.senders[0].id);
        if(data.bill_types && data.bill_types.length > 0) setBillTypeId(data.bill_types[0].id);
      })
      .catch(err => console.error("Failed to load settings:", err));
  }, []);

  const addFiles = (newFiles) => {
    const pdfs = Array.from(newFiles).filter(f => f.type === 'application/pdf');
    if (pdfs.length > 0) {
      setFiles(prev => [...prev, ...pdfs]);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.currentTarget.classList.remove('active');
    if (e.dataTransfer.files) {
      addFiles(e.dataTransfer.files);
    }
  };

  const handleFileChange = (e) => {
    if (e.target.files) {
      addFiles(e.target.files);
    }
  };
  
  const removeFile = (indexToRemove) => {
    setFiles(prev => prev.filter((_, idx) => idx !== indexToRemove));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (files.length === 0) {
      setStatus('Please select at least one PDF file.');
      return;
    }

    setLoading(true);
    setStatus('Sending Email...');

    const formData = new FormData();
    files.forEach(f => {
      formData.append('files', f);
    });
    formData.append('sender_id', senderId);
    formData.append('receiver_email', receiverEmail);
    formData.append('receiver_name', receiverName);
    formData.append('cc_email', ccEmail);
    formData.append('bill_type_id', billTypeId);
    formData.append('phone', phone);

    try {
      const res = await fetch('http://127.0.0.1:8000/api/send-bill', {
        method: 'POST',
        body: formData,
      });
      
      const data = await res.json();
      
      if (!res.ok) {
        throw new Error(data.detail || "Failed to send bill.");
      }

      setStatus('Success! Email sent.');

      // Reset specific fields
      setReceiverEmail('');
      setReceiverName('');
      setPhone('');
      setFiles([]);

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
      setStatus('Please enter Receiver Name and Phone for WhatsApp.');
      return;
    }
    const safePhone = phone.replace(/\s+/g, '').replace(/-/g, '').replace('+', '');
    const company = settings.company_name || "RAJANI & CO.";
    const msg = `Dear ${receiverName}, your invoice from ${company} has been sent to your email. Please check and process the payment at your earliest convenience.`;
    const url = `https://wa.me/${safePhone}?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank');
  };

  if (!settings) return <div className="text-muted animate-fade-in">Loading...</div>;

  return (
    <div className="animate-fade-in">
      <div className="page-header">
        <h1 className="page-title">Send Bill</h1>
        <p className="page-subtitle">Configure the email and upload the invoice PDF.</p>
      </div>

      <div 
        className="drop-zone"
        onDragOver={(e) => { e.preventDefault(); e.currentTarget.classList.add('active'); }}
        onDragLeave={(e) => { e.preventDefault(); e.currentTarget.classList.remove('active'); }}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current.click()}
        style={{ padding: '2rem' }}
      >
        <div className="drop-icon" style={{ fontSize: '2.5rem' }}>📤</div>
        {files.length > 0 ? (
          <div style={{ marginTop: '1rem' }} onClick={(e) => e.stopPropagation()}>
            <p style={{ marginBottom: '1rem', color: 'var(--text-muted)' }}>{files.length} file(s) queued for attachment:</p>
            {files.map((f, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.5rem 1rem', background: 'rgba(255,255,255,0.05)', borderRadius: '8px', marginBottom: '0.5rem' }}>
                <span style={{ color: 'var(--primary)', fontWeight: 'bold' }}>📄 {f.name}</span>
                <button 
                  type="button"
                  onClick={() => removeFile(i)}
                  style={{ background: 'transparent', border: 'none', color: '#f87171', cursor: 'pointer', fontSize: '1.2rem', padding: '0.2rem' }}
                  title="Remove File"
                >
                  ❌
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p style={{ color: 'var(--text-muted)' }}>Drag & Drop PDF Invoices here, or click to browse</p>
        )}
      </div>
      <input 
        type="file" 
        accept="application/pdf"
        multiple
        ref={fileInputRef} 
        style={{ display: 'none' }} 
        onChange={handleFileChange}
      />

      {status && (
        <div className={status.includes('Error') ? "alert-error" : "alert-success"}>
          {status}
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <div className="grid-2">
          {/* Column 1 */}
          <div>
            <div className="form-group">
              <label>Sender Account</label>
              <select value={senderId} onChange={e => setSenderId(e.target.value)} required>
                {settings.senders.map(s => (
                  <option key={s.id} value={s.id}>{s.email}</option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label>Receiver Name</label>
              <input 
                type="text" 
                value={receiverName} 
                onChange={e => setReceiverName(e.target.value)} 
                required 
                placeholder="Ex. John Doe"
              />
            </div>

            <div className="form-group">
              <label>Receiver Email</label>
              <input 
                type="email" 
                value={receiverEmail} 
                onChange={e => setReceiverEmail(e.target.value)} 
                required 
                placeholder="Ex. john@example.com"
              />
            </div>

            <div className="form-group">
              <label>CC Email (comma separated)</label>
              <input 
                type="text" 
                value={ccEmail} 
                onChange={e => setCcEmail(e.target.value)} 
                placeholder="Ex. manager@example.com"
              />
            </div>
          </div>

          {/* Column 2 */}
          <div>
            <div className="form-group">
              <label>Bill Type (Template)</label>
              <select value={billTypeId} onChange={e => setBillTypeId(e.target.value)} required>
                {settings.bill_types.map(b => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label>Receiver Phone Number (for WhatsApp)</label>
              <input 
                type="text" 
                value={phone} 
                onChange={e => setPhone(e.target.value)} 
                placeholder="Ex. +91 9876543210 (Optional)"
              />
            </div>
          </div>
        </div>

        <div className="mt-2" style={{ display: 'flex', gap: '1rem', justifyContent: 'flex-end' }}>
          <button type="button" className="primary-btn" onClick={handleWhatsApp} style={{ width: 'auto', background: 'linear-gradient(135deg, #10b981, #059669)' }}>
            💬 Send WhatsApp
          </button>
          <button type="submit" className="primary-btn" disabled={loading} style={{ width: 'auto' }}>
            {loading ? '🚀 Processing...' : '✉️ Send Mail'}
          </button>
        </div>
      </form>
    </div>
  );
}
