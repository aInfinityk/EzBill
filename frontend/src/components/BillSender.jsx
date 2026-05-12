import { useState, useEffect, useRef } from 'react';

const API_BASE = '/api';

export default function BillSender({ settings, onStatus, isActive }) {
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

  // Registry + Autocomplete state
  const [registry, setRegistry] = useState([]);
  const [nameQuery, setNameQuery] = useState('');
  const [emailQuery, setEmailQuery] = useState('');
  const [showNameDropdown, setShowNameDropdown] = useState(false);
  const [showEmailDropdown, setShowEmailDropdown] = useState(false);
  const nameDropRef = useRef(null);
  const emailDropRef = useRef(null);

  // Auto-save dialog state
  const [showSavePrompt, setShowSavePrompt] = useState(false);
  const [pendingDispatch, setPendingDispatch] = useState(null);

  // Fetch registry on mount and when tab becomes active
  useEffect(() => {
    if (isActive !== false) {
      fetch(`${API_BASE}/registry`)
        .then(res => res.json())
        .then(data => setRegistry(Array.isArray(data) ? data : []))
        .catch(() => {});
    }
  }, [isActive]);

  // Close dropdowns on outside click
  useEffect(() => {
    const handler = (e) => {
      if (nameDropRef.current && !nameDropRef.current.contains(e.target)) setShowNameDropdown(false);
      if (emailDropRef.current && !emailDropRef.current.contains(e.target)) setShowEmailDropdown(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // Initialize form when settings load or change
  useEffect(() => {
    if (!settings) return;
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
      if (!currentSender.assigned_template_ids.includes(billTypeId)) {
        setBillTypeId(currentSender.assigned_template_ids[0]);
      }
    } else {
      setBillTypeId('');
    }
  }, [senderId, settings, billTypeId]);

  // --- Autocomplete helpers ---
  const filteredByName = registry.filter(c =>
    nameQuery.length > 0 && c.name.toLowerCase().includes(nameQuery.toLowerCase())
  ).slice(0, 8);

  const filteredByEmail = registry.filter(c =>
    emailQuery.length > 0 && c.email && c.email.toLowerCase().includes(emailQuery.toLowerCase())
  ).slice(0, 8);

  const selectClient = (client) => {
    setReceiverName(client.name);
    setNameQuery(client.name);
    setReceiverEmail(client.email || '');
    setEmailQuery(client.email || '');
    setCcEmail(client.cc || '');
    setPhone(client.phone || '');
    setShowNameDropdown(false);
    setShowEmailDropdown(false);
  };

  const handleNameChange = (val) => {
    setNameQuery(val);
    setReceiverName(val);
    setShowNameDropdown(val.length > 0);
  };

  const handleEmailChange = (val) => {
    setEmailQuery(val);
    setReceiverEmail(val);
    setShowEmailDropdown(val.length > 0);
  };

  // --- File handling ---
  const addFiles = async (newFiles) => {
    const pdfs = Array.from(newFiles).filter(f => f.type === 'application/pdf');
    if (pdfs.length > 0) {
      setFiles(prev => [...prev, ...pdfs]);
      
      // Auto-extract name if field is empty
      if (!receiverName && !loading) {
        const formData = new FormData();
        formData.append('file', pdfs[0]);
        try {
          const res = await fetch('/api/analyze-pdf', { method: 'POST', body: formData });
          const data = await res.json();
          if (data.suggested_name) {
            handleNameChange(data.suggested_name);
            onStatus(`Detected client: ${data.suggested_name}`, 'info');
          }
        } catch (err) {
          console.error("Auto-extraction failed", err);
        }
      }
    }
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

  // --- Dispatch logic ---
  const performDispatch = async () => {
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

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (files.length === 0) {
      onStatus('Please select at least one PDF invoice.', 'error');
      return;
    }

    // Check if client exists in registry
    const isKnown = registry.some(c =>
      c.name.toLowerCase() === receiverName.trim().toLowerCase() &&
      c.email.toLowerCase() === receiverEmail.trim().toLowerCase()
    );

    const shouldPrompt = settings?.prompt_save_unknown_clients !== false;

    if (!isKnown && shouldPrompt && receiverName.trim() && receiverEmail.trim()) {
      // Show custom confirmation dialog
      setPendingDispatch(true);
      setShowSavePrompt(true);
    } else {
      performDispatch();
    }
  };

  const handleSaveAndDispatch = async () => {
    // Save to registry, then dispatch
    try {
      await fetch(`${API_BASE}/registry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: receiverName.trim(), email: receiverEmail.trim(), cc: ccEmail.trim(), phone: phone.trim() })
      });
      // Refresh local registry
      const res = await fetch(`${API_BASE}/registry`);
      const data = await res.json();
      setRegistry(Array.isArray(data) ? data : []);
    } catch {
      // Continue dispatch even if save fails
    }
    setShowSavePrompt(false);
    setPendingDispatch(null);
    performDispatch();
  };

  const handleSkipAndDispatch = () => {
    setShowSavePrompt(false);
    setPendingDispatch(null);
    performDispatch();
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
  const currentCompany = currentSender?.company_name || "Dispatch Center";
  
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
        <div className="sticky-actions">
          <button type="button" className="secondary-btn" onClick={handleWhatsApp}>💬 WhatsApp Alert</button>
          <button type="submit" className="primary-btn pulse" disabled={loading} style={{ width: 'auto' }}>
            {loading ? 'Initializing...' : '✉️ Dispatch Invoice'}
          </button>
        </div>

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

            {/* Receiver Name — Autocomplete */}
            <div className="form-group" ref={nameDropRef}>
              <label>Receiver Name</label>
              <div className="autocomplete-wrapper">
                <input
                  type="text"
                  value={nameQuery}
                  onChange={e => handleNameChange(e.target.value)}
                  onFocus={() => nameQuery.length > 0 && setShowNameDropdown(true)}
                  required
                  placeholder="Start typing to search registry..."
                  autoComplete="off"
                />
                {showNameDropdown && filteredByName.length > 0 && (
                  <div className="autocomplete-dropdown">
                    {filteredByName.map(c => (
                      <div key={c.id} className="autocomplete-item" onClick={() => selectClient(c)}>
                        <span className="ac-avatar">{c.name.charAt(0).toUpperCase()}</span>
                        <div className="ac-info">
                          <span className="ac-name">{c.name}</span>
                          <span className="ac-email">{c.email || 'No email'}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Receiver Email — Autocomplete */}
            <div className="form-group" ref={emailDropRef}>
              <label>Receiver Email</label>
              <div className="autocomplete-wrapper">
                <input
                  type="email"
                  value={emailQuery}
                  onChange={e => handleEmailChange(e.target.value)}
                  onFocus={() => emailQuery.length > 0 && setShowEmailDropdown(true)}
                  required
                  placeholder="Start typing to search registry..."
                  autoComplete="off"
                />
                {showEmailDropdown && filteredByEmail.length > 0 && (
                  <div className="autocomplete-dropdown">
                    {filteredByEmail.map(c => (
                      <div key={c.id} className="autocomplete-item" onClick={() => selectClient(c)}>
                        <span className="ac-avatar">{c.name.charAt(0).toUpperCase()}</span>
                        <div className="ac-info">
                          <span className="ac-name">{c.email}</span>
                          <span className="ac-email">{c.name}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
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

        {/* Buttons moved to top sticky bar */}
      </form>

      {/* Auto-Save Confirmation Dialog */}
      {showSavePrompt && (
        <div className="modal-overlay" onClick={handleSkipAndDispatch}>
          <div className="confirm-dialog glass-panel animate-fade-in" onClick={e => e.stopPropagation()}>
            <div className="confirm-icon">📋</div>
            <h3>New Client Detected</h3>
            <p className="text-muted" style={{ margin: '0.75rem 0 1.5rem', lineHeight: 1.6 }}>
              <strong style={{ color: 'var(--text-light)' }}>{receiverName}</strong> ({receiverEmail}) is not in your Registry.
              <br />Would you like to save them for future dispatches?
            </p>
            <div className="confirm-actions">
              <button className="secondary-btn" onClick={handleSkipAndDispatch}>Skip & Send</button>
              <button className="primary-btn" style={{ width: 'auto' }} onClick={handleSaveAndDispatch}>Save & Send</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
