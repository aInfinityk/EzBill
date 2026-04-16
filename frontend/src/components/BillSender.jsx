import { useState, useEffect, useRef } from 'react';

export default function BillSender({ settings, onStatus }) {
  const [files, setFiles] = useState([]);
  
  // Form state
  const [senderId, setSenderId] = useState('');
  const [receiverEmail, setReceiverEmail] = useState('');
  const [receiverName, setReceiverName] = useState('');
  const [ccEmail, setCcEmail] = useState('');
  const [billTypeId, setBillTypeId] = useState('');
  const [phone, setPhone] = useState('');
  
  const [loading, setLoading] = useState(false);
  const [isManualEdit, setIsManualEdit] = useState(false);
  const [manualSubject, setManualSubject] = useState('');
  const [manualBody, setManualBody] = useState('');
  const fileInputRef = useRef(null);

  // Initialize form when settings load or change
  useEffect(() => {
    if (!settings) return;
    
    // Default to first sender if nothing selected
    if (!senderId && settings.senders?.length > 0) {
      const firstSender = settings.senders[0];
      setSenderId(firstSender.id);
      if (firstSender.assigned_template_ids?.length > 0) {
        setBillTypeId(firstSender.assigned_template_ids[0]);
      }
    }
  }, [settings, senderId]);

  // Sync Bill Type list when Sender changes or settings update
  useEffect(() => {
    if (!settings || !senderId) return;
    const currentSender = settings.senders.find(s => s.id === senderId);
    if (currentSender?.assigned_template_ids?.length > 0) {
      // If current billTypeId is not in the new sender's list, reset it
      if (!currentSender.assigned_template_ids.includes(billTypeId)) {
        setBillTypeId(currentSender.assigned_template_ids[0]);
      }
    } else {
      setBillTypeId('');
    }
  }, [senderId, settings, billTypeId]);

  const addFiles = (newFiles) => {
    const pdfs = Array.from(newFiles).filter(f => f.type === 'application/pdf');
    if (pdfs.length > 0) setFiles(prev => [...prev, ...pdfs]);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.currentTarget.classList.remove('active');
    if (e.dataTransfer.files) addFiles(e.dataTransfer.files);
  };

  const handleFileChange = (e) => {
    if (e.target.files) addFiles(e.target.files);
    e.target.value = null;
  };
  
  const removeFile = (idx) => setFiles(prev => prev.filter((_, i) => i !== idx));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (files.length === 0) {
      onStatus('Please select at least one PDF invoice.', 'error');
      return;
    }

    setLoading(true);
    onStatus('Processing dispatch request...', 'loading');

    const formData = new FormData();
    files.forEach(f => formData.append('files', f));
    formData.append('sender_id', senderId);
    formData.append('receiver_email', receiverEmail);
    formData.append('receiver_name', receiverName);
    formData.append('cc_email', ccEmail);
    formData.append('bill_type_id', billTypeId);
    formData.append('phone', phone);
    if (isManualEdit) {
      formData.append('subject', manualSubject);
      formData.append('body', manualBody);
    }

    try {
      const res = await fetch('/api/send-bill', { method: 'POST', body: formData });
      const data = await res.json();
      
      if (!res.ok) throw new Error(data.detail || "Dispatch failed.");

      if (data.status === 'enqueued') {
        onStatus('Dispatch task initiated successfully.', 'success');
        setFiles([]); 
      } else {
        onStatus('Invoice processed and sent.', 'success');
      }
    } catch (err) {
      onStatus(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleWhatsApp = (e) => {
    e.preventDefault();
    if (!phone || !receiverName) {
      onStatus('Receiver Name and Phone are required for WhatsApp alerts.', 'error');
      return;
    }
    const safePhone = phone.replace(/[^0-9]/g, '');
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

  const toggleManualEdit = () => {
    setManualSubject(interpolate(currentBillType.subject));
    setManualBody(interpolate(currentBillType.body));
    setIsManualEdit(true);
  };

  const resetManualEdit = () => {
    setIsManualEdit(false);
    setManualSubject('');
    setManualBody('');
  };

  if (!settings) return <div className="text-muted animate-fade-in">Establishing secure connection...</div>;

  const currentSender = settings?.senders?.find(s => s.id === senderId);
  const currentCompany = currentSender?.company_name || "Tally Sender";
  
  const availableTemplates = (settings.master_bill_types || [])
    .filter(bt => currentSender?.assigned_template_ids?.includes(bt.id));
    
  const currentBillType = availableTemplates.find(b => b.id === billTypeId);

  return (
    <div className="animate-fade-in">
      <div className="page-header">
        <h1 className="page-title">Send Bill - <span style={{ color: 'var(--primary)' }}>{currentCompany}</span></h1>
        <p className="page-subtitle">Configure dispatch details for <strong>{currentCompany}</strong>.</p>
      </div>

      <div 
        className="drop-zone"
        onDragOver={(e) => { e.preventDefault(); e.currentTarget.classList.add('active'); }}
        onDragLeave={(e) => { e.preventDefault(); e.currentTarget.classList.remove('active'); }}
        onDrop={handleDrop}
      >
        {files.length > 0 ? (
          <div className="file-list" onClick={(e) => e.stopPropagation()}>
            <p className="mb-2 text-muted">{files.length} file(s) queued for dispatch:</p>
            {files.map((f, i) => (
              <div key={i} className="file-item">
                <span className="file-info">📄 {f.name}</span>
                <button type="button" className="icon-btn" onClick={(e) => { e.stopPropagation(); removeFile(i); }}>❌</button>
              </div>
            ))}
          </div>
        ) : (
          <div onClick={() => fileInputRef.current.click()} style={{ width: '100%', height: '100%' }}>
            <div className="drop-icon">📤</div>
            <p className="text-muted">Drag & Drop PDF Invoices here, or click to browse</p>
          </div>
        )}
      </div>
      <input type="file" accept="application/pdf" multiple ref={fileInputRef} style={{ display: 'none' }} onChange={handleFileChange} />

      <form onSubmit={handleSubmit}>
        <div className="grid-2">
          <div>
            <div className="form-group">
              <label>Service Account Profile</label>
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
              <label>CC Email (Carbon Copy)</label>
              <input type="text" value={ccEmail} onChange={e => setCcEmail(e.target.value)} placeholder="Ex. manager@example.com" />
            </div>
          </div>

          <div>
            <div className="form-group">
              <label>Service Package (Email Template)</label>
              <select value={billTypeId} onChange={e => setBillTypeId(e.target.value)} required>
                {availableTemplates.map(b => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
                {availableTemplates.length === 0 && <option value="">No packages assigned</option>}
              </select>
            </div>

            <div className="form-group">
              <label>WhatsApp Contact Number</label>
              <input type="text" value={phone} onChange={e => setPhone(e.target.value)} placeholder="Ex. +91 9876543210" />
            </div>
          </div>
        </div>

        {currentBillType && (
          <div className="preview-panel">
            <div className="preview-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>📧 Live Document Preview</span>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                {!isManualEdit ? (
                  <button 
                    type="button" 
                    className="secondary-btn"
                    style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem' }} 
                    onClick={toggleManualEdit}
                  >
                    📝 Customize Email
                  </button>
                ) : (
                  <button 
                    type="button" 
                    className="secondary-btn"
                    style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem', borderColor: '#ef4444', color: '#f87171' }} 
                    onClick={resetManualEdit}
                  >
                    🔄 Revert to Template
                  </button>
                )}
              </div>
            </div>
            <div className="preview-meta">
              <div className="preview-meta-row">
                <span className="preview-label">From:</span>
                <span className="preview-value">{currentCompany} &lt;{currentSender?.email}&gt;</span>
              </div>
              <div className="preview-meta-row" style={{ alignItems: 'center' }}>
                <span className="preview-label">Subject:</span>
                {isManualEdit ? (
                  <input 
                    type="text" 
                    className="preview-value" 
                    style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid var(--glass-border)', borderRadius: '4px', width: '100%', padding: '2px 5px', color: 'var(--text-light)' }}
                    value={manualSubject}
                    onChange={(e) => setManualSubject(e.target.value)}
                  />
                ) : (
                  <span className="preview-value">{interpolate(currentBillType.subject)}</span>
                )}
              </div>
            </div>
            <div className="preview-content">
              {isManualEdit ? (
                <textarea 
                  style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid var(--glass-border)', borderRadius: '4px', width: '100%', padding: '5px', color: 'var(--text-light)', minHeight: '150px', fontFamily: 'inherit', fontSize: 'inherit' }}
                  value={manualBody}
                  onChange={(e) => setManualBody(e.target.value)}
                />
              ) : (
                interpolate(currentBillType.body)
              )}
            </div>
          </div>
        )}

        <div className="mt-2" style={{ display: 'flex', gap: '1rem', justifyContent: 'flex-end' }}>
          <button type="button" className="secondary-btn" onClick={handleWhatsApp}>💬 WhatsApp Alert</button>
          <button type="submit" className="primary-btn pulse" disabled={loading} style={{ width: 'auto' }}>
            {loading ? 'Initializing...' : '✉️ Dispatch Invoice'}
          </button>
        </div>
      </form>
    </div>
  );
}
