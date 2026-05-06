import { useState, useEffect, useRef } from 'react';

const API_BASE = '/api';

export default function CustomerRegistry({ settings, onStatus, isActive }) {
  const [clients, setClients] = useState([]);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [newClient, setNewClient] = useState({ name: '', email: '', cc: '', phone: '' });
  const [loading, setLoading] = useState(true);
  const [editingClient, setEditingClient] = useState(null);
  const nameRef = useRef(null);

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
        <button className="primary-btn" style={{ width: 'auto', padding: '0.75rem 1.5rem' }} onClick={() => setShowModal(true)}>
          + Add Client
        </button>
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
    </div>
  );
}
