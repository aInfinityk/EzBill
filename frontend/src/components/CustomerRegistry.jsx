import { useState, useEffect, useRef } from 'react';

const API_BASE = '/api';

export default function CustomerRegistry({ settings, onStatus, isActive }) {
  const [clients, setClients] = useState([]);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [newClient, setNewClient] = useState({ name: '', email: '', cc: '', phone: '' });
  const [loading, setLoading] = useState(true);
  const [editingClient, setEditingClient] = useState(null);
  const [importPreview, setImportPreview] = useState(null);
  const [importOptions, setImportOptions] = useState({ extractNames: true, duplicateAction: 'skip' });
  const nameRef = useRef(null);
  const fileInputRef = useRef(null);

  const fetchClients = async () => {
    try {
      const res = await fetch(`${API_BASE}/registry`);
      const data = await res.json();
      setClients(data);
    } catch {
      onStatus('Failed to load registry.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { if (isActive !== false) fetchClients(); }, [isActive]);
  useEffect(() => { if (showModal && nameRef.current) nameRef.current.focus(); }, [showModal]);

  const handleAdd = async () => {
    if (!newClient.name.trim()) { onStatus('Client name is required.', 'error'); return; }
    try {
      const res = await fetch(`${API_BASE}/registry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newClient)
      });
      const data = await res.json();
      if (data.status === 'success') {
        onStatus(`${newClient.name} added to registry.`, 'success');
        setNewClient({ name: '', email: '', cc: '', phone: '' });
        setShowModal(false);
        fetchClients();
      }
    } catch {
      onStatus('Failed to add client.', 'error');
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const formData = new FormData();
    formData.append('file', file);

    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/registry/import-csv/analyze`, {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (res.ok && data.status === 'success') {
        setImportPreview(data.records);
      } else {
        onStatus(data.detail || 'Failed to analyze CSV.', 'error');
      }
    } catch (err) {
      onStatus('Failed to analyze CSV.', 'error');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
      setLoading(false);
    }
  };

  const executeImport = async () => {
    if (!importPreview) return;
    setLoading(true);
    
    const payload = { create: [], update: [] };
    let skippedInvalid = 0;
    
    importPreview.forEach(record => {
      let finalName = record.original_name;
      
      if (record.status === 'invalid') {
        skippedInvalid++;
        return;
      }
      
      if (record.status === 'missing_name') {
        if (importOptions.extractNames) {
          finalName = record.suggested_name;
        } else {
          skippedInvalid++;
          return;
        }
      }
      
      const clientData = {
        name: finalName,
        email: record.original_email,
        cc: record.cc,
        phone: record.phone
      };
      
      if (record.status === 'duplicate') {
        if (importOptions.duplicateAction === 'overwrite') {
          payload.update.push({ ...clientData, id: record.existing_id });
        }
        // If 'skip', we do nothing
      } else {
        payload.create.push(clientData);
      }
    });
    
    if (payload.create.length === 0 && payload.update.length === 0) {
      onStatus('No records selected for import.', 'error');
      setImportPreview(null);
      setLoading(false);
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/registry/import-csv/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (res.ok && data.status === 'success') {
        onStatus(data.message, 'success');
        setImportPreview(null);
        fetchClients();
      } else {
        onStatus(data.detail || 'Failed to execute import.', 'error');
      }
    } catch (err) {
      onStatus('Failed to execute import.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (client) => {
    try {
      await fetch(`${API_BASE}/registry/${client.id}`, { method: 'DELETE' });
      onStatus(`${client.name} removed.`, 'success');
      fetchClients();
    } catch {
      onStatus('Failed to delete client.', 'error');
    }
  };

  const handleEdit = (client) => {
    setEditingClient({ ...client });
  };

  const handleSaveEdit = async () => {
    if (!editingClient.name.trim()) { onStatus('Client name is required.', 'error'); return; }
    try {
      const res = await fetch(`${API_BASE}/registry/${editingClient.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editingClient)
      });
      const data = await res.json();
      if (data.status === 'success') {
        onStatus(`${editingClient.name} updated.`, 'success');
        setEditingClient(null);
        fetchClients();
      }
    } catch {
      onStatus('Failed to update client.', 'error');
    }
  };

  const filtered = clients.filter(c => {
    const q = search.toLowerCase();
    return c.name.toLowerCase().includes(q) || c.email.toLowerCase().includes(q) || (c.cc || '').toLowerCase().includes(q) || (c.phone || '').includes(q);
  });

  return (
    <div className="animate-fade-in">
      <div className="page-header">
        <h1 className="page-title">Client Registry</h1>
        <p className="page-subtitle">Manage your client contacts for quick dispatch.</p>
      </div>

      {/* Toolbar */}
      <div className="registry-toolbar">
        <div className="registry-search-wrap">
          <span className="search-icon">🔍</span>
          <input
            type="text"
            placeholder="Search by name, email, or phone..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="registry-search"
          />
          {search && (
            <button className="search-clear" onClick={() => setSearch('')}>✕</button>
          )}
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <input 
            type="file" 
            accept=".csv" 
            ref={fileInputRef} 
            style={{ display: 'none' }} 
            onChange={handleFileUpload} 
          />
          <button className="secondary-btn" style={{ padding: '0.75rem 1rem' }} onClick={() => fileInputRef.current?.click()}>
            📥 Import CSV
          </button>
          <button className="primary-btn" style={{ width: 'auto', padding: '0.75rem 1.5rem' }} onClick={() => setShowModal(true)}>
            + Add Client
          </button>
        </div>
      </div>

      {/* Stats Bar */}
      <div className="registry-stats">
        <span className="stat-chip">{clients.length} total</span>
        {search && <span className="stat-chip accent">{filtered.length} match{filtered.length !== 1 ? 'es' : ''}</span>}
      </div>

      {/* Table */}
      {loading ? (
        <div className="glass-panel" style={{ padding: '3rem', textAlign: 'center' }}>
          <div className="spinner" style={{ margin: '0 auto 1rem' }}></div>
          <p className="text-muted">Loading registry...</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="glass-panel" style={{ padding: '3rem', textAlign: 'center' }}>
          <div style={{ fontSize: '3rem', marginBottom: '1rem', opacity: 0.3 }}>📋</div>
          <p className="text-muted">{search ? 'No clients match your search.' : 'No clients yet. Add your first one!'}</p>
        </div>
      ) : (
        <div className="registry-table-wrap glass-panel">
          <table className="registry-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>CC</th>
                <th>Phone</th>
                <th>Added</th>
                <th style={{ width: '90px' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(client => (
                editingClient && editingClient.id === client.id ? (
                  <tr key={client.id} className="registry-row editing-row">
                    <td className="registry-cell name-cell">
                      <span className="client-avatar">{editingClient.name.charAt(0).toUpperCase()}</span>
                      <input type="text" value={editingClient.name} onChange={e => setEditingClient({...editingClient, name: e.target.value})} className="inline-edit-input" />
                    </td>
                    <td className="registry-cell"><input type="email" value={editingClient.email} onChange={e => setEditingClient({...editingClient, email: e.target.value})} className="inline-edit-input" /></td>
                    <td className="registry-cell"><input type="text" value={editingClient.cc} onChange={e => setEditingClient({...editingClient, cc: e.target.value})} className="inline-edit-input" /></td>
                    <td className="registry-cell"><input type="text" value={editingClient.phone} onChange={e => setEditingClient({...editingClient, phone: e.target.value})} className="inline-edit-input" /></td>
                    <td className="registry-cell date-cell">
                      {client.added_at ? new Date(client.added_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' }) : '—'}
                    </td>
                    <td className="registry-cell">
                      <div style={{ display: 'flex', gap: '0.25rem' }}>
                        <button className="icon-btn" onClick={handleSaveEdit} title="Save changes" style={{ color: '#22c55e' }}>✔</button>
                        <button className="icon-btn" onClick={() => setEditingClient(null)} title="Cancel edit" style={{ color: '#ef4444' }}>✕</button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  <tr key={client.id} className="registry-row">
                    <td className="registry-cell name-cell">
                      <span className="client-avatar">{client.name.charAt(0).toUpperCase()}</span>
                      {client.name}
                    </td>
                    <td className="registry-cell">{client.email || <span className="text-muted">—</span>}</td>
                    <td className="registry-cell">{client.cc || <span className="text-muted">—</span>}</td>
                    <td className="registry-cell">{client.phone || <span className="text-muted">—</span>}</td>
                    <td className="registry-cell date-cell">
                      {client.added_at ? new Date(client.added_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' }) : '—'}
                    </td>
                    <td className="registry-cell">
                      <div style={{ display: 'flex', gap: '0.25rem' }}>
                        <button className="icon-btn" onClick={() => handleEdit(client)} title="Edit client">✏️</button>
                        <button className="icon-btn delete-btn" onClick={() => handleDelete(client)} title="Remove client">🗑</button>
                      </div>
                    </td>
                  </tr>
                )
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Add Client Modal */}
      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal-form glass-panel animate-fade-in" onClick={e => e.stopPropagation()}>
            <h2 style={{ marginBottom: '0.5rem' }}>Add New Client</h2>
            <p className="text-muted" style={{ marginBottom: '1.5rem', fontSize: '0.85rem' }}>
              This client will appear in the dispatch autocomplete.
            </p>

            <div className="form-group">
              <label>Client Name *</label>
              <input ref={nameRef} type="text" value={newClient.name} onChange={e => setNewClient({ ...newClient, name: e.target.value })} placeholder="e.g. Acme Corp" />
            </div>
            <div className="form-group">
              <label>Email Address</label>
              <input type="email" value={newClient.email} onChange={e => setNewClient({ ...newClient, email: e.target.value })} placeholder="e.g. accounts@acme.com" />
            </div>
            <div className="form-group">
              <label>CC Email (Carbon Copy)</label>
              <input type="email" value={newClient.cc} onChange={e => setNewClient({ ...newClient, cc: e.target.value })} placeholder="e.g. manager@acme.com" />
            </div>
            <div className="form-group">
              <label>Phone Number</label>
              <input type="text" value={newClient.phone} onChange={e => setNewClient({ ...newClient, phone: e.target.value })} placeholder="e.g. +91 9876543210" />
            </div>

            <div className="modal-actions">
              <button className="secondary-btn" onClick={() => setShowModal(false)}>Cancel</button>
              <button className="primary-btn" style={{ width: 'auto' }} onClick={handleAdd}>Save Client</button>
            </div>
          </div>
        </div>
      )}

      {/* Import Preview Modal */}
      {importPreview && (
        <div className="modal-overlay" onClick={() => setImportPreview(null)}>
          <div className="modal-form glass-panel animate-fade-in" style={{ maxWidth: '540px' }} onClick={e => e.stopPropagation()}>
            <h2 style={{ marginBottom: '0.5rem' }}>Import Analysis</h2>
            <p className="text-muted" style={{ marginBottom: '1.5rem', fontSize: '0.85rem' }}>
              We've analyzed your CSV. Please select how to handle the following scenarios:
            </p>

            <div className="glass-panel" style={{ padding: '1rem', background: 'rgba(0,0,0,0.2)', marginBottom: '1.5rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Total Records</div>
                  <div style={{ fontSize: '1.25rem', fontWeight: '700' }}>{importPreview.length}</div>
                </div>
                <div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Ready</div>
                  <div style={{ fontSize: '1.25rem', fontWeight: '700', color: '#34d399' }}>
                    {importPreview.filter(r => r.status === 'valid').length}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Missing Name</div>
                  <div style={{ fontSize: '1.25rem', fontWeight: '700', color: '#fbbf24' }}>
                    {importPreview.filter(r => r.status === 'missing_name').length}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Duplicates</div>
                  <div style={{ fontSize: '1.25rem', fontWeight: '700', color: '#f87171' }}>
                    {importPreview.filter(r => r.status === 'duplicate').length}
                  </div>
                </div>
              </div>
            </div>

            {importPreview.some(r => r.status === 'missing_name') && (
              <div className="form-group">
                <label className="dm-checkbox-label">
                  <input 
                    type="checkbox" 
                    checked={importOptions.extractNames} 
                    onChange={e => setImportOptions({ ...importOptions, extractNames: e.target.checked })}
                  />
                  <span>Extract missing names from email addresses (e.g. 'john' from 'john@doe.com')</span>
                </label>
              </div>
            )}

            {importPreview.some(r => r.status === 'duplicate') && (
              <div className="form-group">
                <label style={{ marginBottom: '0.5rem', display: 'block' }}>Duplicate Handling (Existing Clients)</label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  <label className="dm-radio-label">
                    <input 
                      type="radio" 
                      name="dupAction" 
                      checked={importOptions.duplicateAction === 'skip'} 
                      onChange={() => setImportOptions({ ...importOptions, duplicateAction: 'skip' })}
                    />
                    <div>
                      <strong>Skip</strong>
                      <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Do not import or change existing clients.</p>
                    </div>
                  </label>
                  <label className="dm-radio-label">
                    <input 
                      type="radio" 
                      name="dupAction" 
                      checked={importOptions.duplicateAction === 'overwrite'} 
                      onChange={() => setImportOptions({ ...importOptions, duplicateAction: 'overwrite' })}
                    />
                    <div>
                      <strong>Overwrite</strong>
                      <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Update existing clients with the data from CSV.</p>
                    </div>
                  </label>
                </div>
              </div>
            )}

            <div className="modal-actions">
              <button className="secondary-btn" onClick={() => setImportPreview(null)}>Cancel</button>
              <button className="primary-btn" style={{ width: 'auto' }} onClick={executeImport}>
                Import Selected Records
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
