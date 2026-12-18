// Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
import { useState, useEffect, useRef, useMemo, useCallback } from 'react';

const API_BASE = '/api';

export default function CustomerRegistry({ onStatus, isActive }) {
  const [clients, setClients] = useState([]);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [newClient, setNewClient] = useState({ name: '', email: '', cc: '', phone: '', group_of: '' });
  const [loading, setLoading] = useState(true);
  const [editingClient, setEditingClient] = useState(null);
  const [deletingClient, setDeletingClient] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [importPreview, setImportPreview] = useState(null);
  const [importOptions, setImportOptions] = useState({ extractNames: true, duplicateAction: 'skip' });
  const [importSearch, setImportSearch] = useState('');
  const [activeGroupDropdown, setActiveGroupDropdown] = useState(null); // null | 'add' | 'inline'
  const [inlineDropdownPos, setInlineDropdownPos] = useState(null);
  const nameRef = useRef(null);
  const fileInputRef = useRef(null);
  const addGroupDropRef = useRef(null);
  const inlineGroupWrapRef = useRef(null);
  const inlineGroupMenuRef = useRef(null);

  const fetchClients = useCallback(async (signal) => {
    try {
      const res = await fetch(`${API_BASE}/registry`, signal ? { signal } : undefined);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const list = Array.isArray(data) ? data : [];
      setClients(list);
      setSelectedIds(prev => {
        if (prev.length === 0) return prev;
        const validIds = new Set(list.map(c => c.id));
        const next = prev.filter(id => validIds.has(id));
        return next.length === prev.length ? prev : next;
      });
    } catch (err) {
      if (err.name === 'AbortError') return;
      onStatus('Failed to load registry.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onStatus]);

  useEffect(() => {
    if (isActive === false) return;
    const controller = new AbortController();
    fetchClients(controller.signal);
    return () => controller.abort();
  }, [isActive, fetchClients]);
  useEffect(() => { if (showModal && nameRef.current) nameRef.current.focus(); }, [showModal]);

  // Close group autocomplete on outside click, Escape, or scroll
  useEffect(() => {
    if (!activeGroupDropdown) return;
    const handleMouseDown = (e) => {
      const insideAdd = addGroupDropRef.current && addGroupDropRef.current.contains(e.target);
      const insideInlineWrap = inlineGroupWrapRef.current && inlineGroupWrapRef.current.contains(e.target);
      const insideInlineMenu = inlineGroupMenuRef.current && inlineGroupMenuRef.current.contains(e.target);
      if (!insideAdd && !insideInlineWrap && !insideInlineMenu) {
        setActiveGroupDropdown(null);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setActiveGroupDropdown(null);
    };
    const handleScroll = (e) => {
      if (activeGroupDropdown === 'inline' && inlineGroupMenuRef.current && inlineGroupMenuRef.current.contains(e.target)) {
        return;
      }
      if (activeGroupDropdown === 'inline') setActiveGroupDropdown(null);
    };
    const handleResize = () => {
      if (activeGroupDropdown === 'inline') setActiveGroupDropdown(null);
    };
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
    };
  }, [activeGroupDropdown]);

  const openInlineGroupDropdown = () => {
    if (inlineGroupWrapRef.current) {
      const rect = inlineGroupWrapRef.current.getBoundingClientRect();
      const width = Math.max(rect.width, 200);
      const spaceBelow = window.innerHeight - rect.bottom;
      const openAbove = spaceBelow < 220 && rect.top > spaceBelow;
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 12));
      setInlineDropdownPos({
        top: openAbove ? 'auto' : `${rect.bottom + 4}px`,
        bottom: openAbove ? `${window.innerHeight - rect.top + 4}px` : 'auto',
        left: `${left}px`,
        width: `${width}px`,
      });
    }
    setActiveGroupDropdown('inline');
  };

  const handleAdd = async () => {
    if (!newClient.name.trim()) { onStatus('Client name is required.', 'error'); return; }
    try {
      const res = await fetch(`${API_BASE}/registry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newClient)
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.status === 'success') {
        onStatus(`${newClient.name} added to registry.`, 'success');
        setNewClient({ name: '', email: '', cc: '', phone: '', group_of: '' });
        setShowModal(false);
        setActiveGroupDropdown(null);
        fetchClients();
      } else {
        onStatus(data.detail || 'Failed to add client.', 'error');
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
    } catch {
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
    
    importPreview.forEach(record => {
      let finalName = record.original_name;
      
      if (record.status === 'invalid') {
        return;
      }
      
      if (record.status === 'missing_name') {
        if (importOptions.extractNames) {
          finalName = record.suggested_name;
        } else {
          return;
        }
      }
      
      const clientData = {
        name: finalName,
        email: record.original_email,
        cc: record.cc,
        phone: record.phone,
        group_of: record.group_of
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
        setImportSearch('');
        fetchClients();
      } else {
        onStatus(data.detail || 'Failed to execute import.', 'error');
      }
    } catch {
      onStatus('Failed to execute import.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (client) => {
    try {
      const res = await fetch(`${API_BASE}/registry/${client.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Delete failed');
      onStatus(`${client.name} removed.`, 'success');
      setDeletingClient(null);
      setSelectedIds(prev => prev.filter(id => id !== client.id));
      fetchClients();
    } catch {
      onStatus('Failed to delete client.', 'error');
    }
  };

  const handleEdit = (client) => {
    setActiveGroupDropdown(null);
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
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.status === 'success') {
        onStatus(`${editingClient.name} updated.`, 'success');
        setEditingClient(null);
        setActiveGroupDropdown(null);
        fetchClients();
      } else {
        onStatus(data.detail || 'Failed to update client.', 'error');
      }
    } catch {
      onStatus('Failed to update client.', 'error');
    }
  };

  const toggleSelection = (id) => {
    setSelectedIds(prev => 
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === filtered.length && filtered.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filtered.map(c => c.id));
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    if (!window.confirm(`Are you sure you want to delete ${selectedIds.length} selected clients?`)) return;

    try {
      const res = await fetch(`${API_BASE}/registry/batch-delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: selectedIds })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.status === 'success') {
        onStatus(`Successfully deleted ${data.deleted_count} clients.`, 'success');
        setSelectedIds([]);
        fetchClients();
      } else {
        onStatus(data.detail || 'Failed to perform bulk deletion.', 'error');
      }
    } catch {
      onStatus('Failed to perform bulk deletion.', 'error');
    }
  };

  const exportSelected = () => {
    if (selectedIds.length === 0) return;
    const selectedClients = clients.filter(c => selectedIds.includes(c.id));
    
    const headers = ['Name', 'Group', 'Email', 'CC', 'Phone', 'Added At'];
    const rows = selectedClients.map(c => [
      c.name,
      c.group_of || '',
      c.email || '',
      c.cc || '',
      c.phone || '',
      c.added_at || ''
    ]);
    
    const csvContent = [headers, ...rows]
      .map(r => r.map(cell => `"${String(cell ?? '').replaceAll('"', '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `registry_export_${new Date().toISOString().slice(0,10)}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const { distinctGroups, groupCounts } = useMemo(() => {
    const counts = new Map();
    const canonical = new Map();
    for (const c of clients) {
      const g = (c.group_of || '').trim();
      if (g) {
        const key = g.toLowerCase();
        const label = canonical.get(key) || g;
        if (!canonical.has(key)) canonical.set(key, label);
        counts.set(label, (counts.get(label) || 0) + 1);
      }
    }
    return { distinctGroups: Array.from(counts.keys()), groupCounts: counts };
  }, [clients]);

  const filteredAddGroups = useMemo(() => {
    const q = (newClient.group_of || '').trim().toLowerCase();
    if (!q) return distinctGroups.slice(0, 8);
    return distinctGroups.filter(g => g.toLowerCase().includes(q)).slice(0, 8);
  }, [distinctGroups, newClient.group_of]);

  const filteredInlineGroups = useMemo(() => {
    const q = (editingClient?.group_of || '').trim().toLowerCase();
    if (!q) return distinctGroups.slice(0, 8);
    return distinctGroups.filter(g => g.toLowerCase().includes(q)).slice(0, 8);
  }, [distinctGroups, editingClient?.group_of]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    if (!q) return clients;
    return clients.filter(c =>
      (c.name || '').toLowerCase().includes(q) ||
      (c.email || '').toLowerCase().includes(q) ||
      (c.cc || '').toLowerCase().includes(q) ||
      (c.phone || '').toLowerCase().includes(q) ||
      (c.group_of || '').toLowerCase().includes(q)
    );
  }, [clients, search]);

  const filteredImportPreview = useMemo(() => {
    if (!importPreview) return [];
    const iq = importSearch.toLowerCase();
    if (!iq) return importPreview;
    return importPreview.filter(r =>
      (r.original_name || '').toLowerCase().includes(iq) ||
      (r.original_email || '').toLowerCase().includes(iq) ||
      (r.cc || '').toLowerCase().includes(iq) ||
      (r.phone || '').toLowerCase().includes(iq) ||
      (r.group_of || '').toLowerCase().includes(iq)
    );
  }, [importPreview, importSearch]);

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
        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
          {selectedIds.length > 0 && (
            <div className="bulk-actions animate-fade-in" style={{ display: 'flex', gap: '0.5rem', marginRight: '0.5rem', paddingRight: '0.5rem', borderRight: '1px solid rgba(255,255,255,0.1)' }}>
              <button 
                className="secondary-btn" 
                onClick={handleBulkDelete} 
                style={{ background: 'rgba(239, 68, 68, 0.1)', borderColor: 'rgba(239, 68, 68, 0.2)', color: '#ef4444' }}
              >
                🗑 Delete ({selectedIds.length})
              </button>
              <button className="secondary-btn" onClick={exportSelected}>
                📤 Export
              </button>
            </div>
          )}
          <input 
            type="file" 
            accept=".csv" 
            ref={fileInputRef} 
            style={{ display: 'none' }} 
            onChange={handleFileUpload} 
          />
          <button className="secondary-btn" onClick={() => fileInputRef.current?.click()}>
            📥 Import CSV
          </button>
          <button className="primary-btn" style={{ width: 'auto' }} onClick={() => setShowModal(true)}>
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
        <div className="registry-table-wrap glass-panel no-pop">
          <table className="registry-table">
            <thead>
              <tr>
                <th style={{ width: '40px' }}>
                  <input 
                    type="checkbox" 
                    checked={selectedIds.length === filtered.length && filtered.length > 0} 
                    onChange={toggleSelectAll}
                    className="registry-checkbox"
                  />
                </th>
                <th>Name</th>
                <th>Group</th>
                <th>Email</th>
                <th>CC</th>
                <th>Phone</th>
                <th style={{ width: '120px' }}>Added</th>
                <th style={{ width: '110px', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(client => (
                editingClient && editingClient.id === client.id ? (
                  <tr key={client.id} className="registry-row editing-row">
                    <td className="registry-cell"></td>
                    <td className="registry-cell name-cell">
                      <span className="client-avatar">{(editingClient.name || '?').charAt(0).toUpperCase()}</span>
                      <input type="text" value={editingClient.name || ''} onChange={e => setEditingClient({...editingClient, name: e.target.value})} className="inline-edit-input" />
                    </td>
                    <td className="registry-cell">
                      <div className="autocomplete-wrapper" ref={inlineGroupWrapRef}>
                        <input
                          type="text"
                          value={editingClient.group_of || ''}
                          onChange={e => {
                            setEditingClient({ ...editingClient, group_of: e.target.value });
                            openInlineGroupDropdown();
                          }}
                          onFocus={openInlineGroupDropdown}
                          className="inline-edit-input"
                          placeholder="Group"
                          autoComplete="off"
                        />
                      </div>
                    </td>
                    <td className="registry-cell"><input type="email" value={editingClient.email || ''} onChange={e => setEditingClient({...editingClient, email: e.target.value})} className="inline-edit-input" /></td>
                    <td className="registry-cell"><input type="text" value={editingClient.cc || ''} onChange={e => setEditingClient({...editingClient, cc: e.target.value})} className="inline-edit-input" /></td>
                    <td className="registry-cell"><input type="text" value={editingClient.phone || ''} onChange={e => setEditingClient({...editingClient, phone: e.target.value})} className="inline-edit-input" /></td>
                    <td className="registry-cell date-cell">
                      {client.added_at ? new Date(client.added_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' }) : '—'}
                    </td>
                    <td className="registry-cell">
                      <div style={{ display: 'flex', gap: '0.25rem' }}>
                        <button type="button" className="icon-btn" onClick={handleSaveEdit} title="Save changes" style={{ color: '#22c55e' }}>✔</button>
                        <button type="button" className="icon-btn" onClick={() => { setEditingClient(null); setActiveGroupDropdown(null); }} title="Cancel edit" style={{ color: '#ef4444' }}>✕</button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  <tr key={client.id} className={`registry-row ${selectedIdSet.has(client.id) ? 'selected' : ''}`}>
                    <td className="registry-cell">
                      <input 
                        type="checkbox" 
                        checked={selectedIdSet.has(client.id)} 
                        onChange={() => toggleSelection(client.id)}
                        className="registry-checkbox"
                      />
                    </td>
                    <td className="registry-cell name-cell" onClick={() => toggleSelection(client.id)} style={{ cursor: 'pointer' }}>
                      <span className="client-avatar">{(client.name || '?').charAt(0).toUpperCase()}</span>
                      {client.name}
                    </td>
                    <td className="registry-cell">{client.group_of || <span className="text-muted">—</span>}</td>
                    <td className="registry-cell">{client.email || <span className="text-muted">—</span>}</td>
                    <td className="registry-cell">{client.cc || <span className="text-muted">—</span>}</td>
                    <td className="registry-cell">{client.phone || <span className="text-muted">—</span>}</td>
                    <td className="registry-cell date-cell">
                      {client.added_at ? new Date(client.added_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' }) : '—'}
                    </td>
                    <td className="registry-cell" style={{ textAlign: 'right' }}>
                      <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
                        <button className="icon-btn" onClick={(e) => { e.stopPropagation(); handleEdit(client); }} title="Edit client" style={{ background: 'rgba(255,255,255,0.05)', padding: '0.4rem', borderRadius: '6px' }}>✏️</button>
                        <button className="icon-btn delete-btn" onClick={(e) => { e.stopPropagation(); setDeletingClient(client); }} title="Remove client" style={{ background: 'rgba(239, 68, 68, 0.1)', padding: '0.4rem', borderRadius: '6px' }}>🗑</button>
                      </div>
                    </td>
                  </tr>
                )
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Fixed-position Group Autocomplete for Inline Table Editing (never clipped by table overflow) */}
      {editingClient && activeGroupDropdown === 'inline' && inlineDropdownPos && filteredInlineGroups.length > 0 && (
        <div
          ref={inlineGroupMenuRef}
          className="autocomplete-dropdown"
          style={{
            position: 'fixed',
            top: inlineDropdownPos.top,
            bottom: inlineDropdownPos.bottom,
            left: inlineDropdownPos.left,
            width: inlineDropdownPos.width,
            right: 'auto',
            zIndex: 1500,
          }}
        >
          {filteredInlineGroups.map(g => (
            <div
              key={`inline-grp-${g}`}
              className="autocomplete-item"
              onMouseDown={(e) => {
                e.preventDefault();
                setEditingClient(prev => (prev ? { ...prev, group_of: g } : prev));
                setActiveGroupDropdown(null);
              }}
            >
              <span className="ac-avatar">🏢</span>
              <div className="ac-info">
                <span className="ac-name">{g}</span>
                <span className="ac-email">{groupCounts.get(g) || 0} members</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Single Client Delete Modal */}
      {deletingClient && (
        <div className="modal-overlay" onClick={() => setDeletingClient(null)}>
          <div className="modal-form glass-panel confirm-dialog animate-fade-in" onClick={e => e.stopPropagation()}>
            <div className="confirm-icon">🗑️</div>
            <h3>Remove Client Record?</h3>
            <p className="text-muted" style={{ fontSize: '0.85rem', margin: '0.5rem 0 1.5rem' }}>
              Are you sure you want to remove <strong>{deletingClient.name}</strong> from your registry?
            </p>
            <div className="confirm-actions">
              <button className="secondary-btn" onClick={() => setDeletingClient(null)}>Cancel</button>
              <button className="secondary-btn" style={{ background: '#ef4444', color: '#fff', borderColor: 'transparent' }} onClick={() => handleDelete(deletingClient)}>
                Yes, Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Client Modal */}
      {showModal && (
        <div className="modal-overlay" onClick={() => { setShowModal(false); setActiveGroupDropdown(null); }}>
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
              <input type="text" value={newClient.cc} onChange={e => setNewClient({ ...newClient, cc: e.target.value })} placeholder="e.g. manager@acme.com" />
            </div>
            <div className="form-group">
              <label>Phone Number</label>
              <input type="text" value={newClient.phone} onChange={e => setNewClient({ ...newClient, phone: e.target.value })} placeholder="e.g. +91 9876543210" />
            </div>
            <div className="form-group" ref={addGroupDropRef}>
              <label>Group / Parent Company</label>
              <div className="autocomplete-wrapper">
                <input
                  type="text"
                  value={newClient.group_of}
                  onChange={e => {
                    setNewClient({ ...newClient, group_of: e.target.value });
                    if (distinctGroups.length > 0) setActiveGroupDropdown('add');
                  }}
                  onFocus={() => {
                    if (distinctGroups.length > 0) setActiveGroupDropdown('add');
                  }}
                  placeholder="e.g. Tata Group"
                  autoComplete="off"
                />
                {activeGroupDropdown === 'add' && filteredAddGroups.length > 0 && (
                  <div className="autocomplete-dropdown">
                    {filteredAddGroups.map(g => (
                      <div
                        key={`add-grp-${g}`}
                        className="autocomplete-item"
                        onClick={() => {
                          setNewClient(prev => ({ ...prev, group_of: g }));
                          setActiveGroupDropdown(null);
                        }}
                      >
                        <span className="ac-avatar">🏢</span>
                        <div className="ac-info">
                          <span className="ac-name">{g}</span>
                          <span className="ac-email">{groupCounts.get(g) || 0} members</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="modal-actions">
              <button className="secondary-btn" onClick={() => { setShowModal(false); setActiveGroupDropdown(null); }}>Cancel</button>
              <button className="primary-btn" style={{ width: 'auto' }} onClick={handleAdd}>Save Client</button>
            </div>
          </div>
        </div>
      )}

      {/* Import Preview Modal */}
      {importPreview && (
        <div className="modal-overlay" onClick={() => { setImportPreview(null); setImportSearch(''); }}>
          <div className="modal-form glass-panel animate-fade-in" style={{ maxWidth: '920px' }} onClick={e => e.stopPropagation()}>
            <h2 style={{ marginBottom: '0.5rem' }}>Import Analysis</h2>
            <p className="text-muted" style={{ marginBottom: '1.5rem', fontSize: '0.85rem' }}>
              We've analyzed your CSV. Please select how to handle the following scenarios:
            </p>

            <div className="glass-panel" style={{ padding: '1rem', background: 'rgba(0,0,0,0.2)', marginBottom: '1rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.75rem', textAlign: 'center' }}>
                <div>
                  <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Total</div>
                  <div style={{ fontSize: '1.1rem', fontWeight: '700' }}>{importPreview.length}</div>
                </div>
                <div>
                  <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Ready</div>
                  <div style={{ fontSize: '1.1rem', fontWeight: '700', color: '#34d399' }}>
                    {importPreview.filter(r => r.status === 'valid').length}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Missing</div>
                  <div style={{ fontSize: '1.1rem', fontWeight: '700', color: '#fbbf24' }}>
                    {importPreview.filter(r => r.status === 'missing_name').length}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Duplicates</div>
                  <div style={{ fontSize: '1.1rem', fontWeight: '700', color: '#f87171' }}>
                    {importPreview.filter(r => r.status === 'duplicate').length}
                  </div>
                </div>
              </div>
            </div>

            <div style={{ marginBottom: '1.5rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                <p style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-light)' }}>Data Preview:</p>
                <div style={{ position: 'relative' }}>
                  <span style={{ position: 'absolute', left: '8px', top: '50%', transform: 'translateY(-50%)', fontSize: '0.7rem', opacity: 0.5 }}>🔍</span>
                  <input 
                    type="text" 
                    placeholder="Search preview..." 
                    style={{ fontSize: '0.7rem', padding: '0.25rem 0.5rem 0.25rem 1.5rem', width: '150px', background: 'rgba(0,0,0,0.3)', height: '24px' }}
                    value={importSearch}
                    onChange={e => setImportSearch(e.target.value)}
                  />
                </div>
              </div>
              <div className="glass-panel no-pop" style={{ maxHeight: '220px', overflow: 'auto', padding: '0', background: 'rgba(0,0,0,0.1)', border: '1px solid rgba(255,255,255,0.05)' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.75rem', tableLayout: 'fixed', minWidth: '800px' }}>
                  <thead style={{ position: 'sticky', top: 0, background: 'var(--bg-dark)', zIndex: 1, boxShadow: '0 1px 0 rgba(255,255,255,0.1)' }}>
                    <tr>
                      <th style={{ padding: '0.75rem 1rem', textAlign: 'left', width: '200px', color: 'var(--text-muted)' }}>Name</th>
                      <th style={{ padding: '0.75rem 1rem', textAlign: 'left', width: '110px', color: 'var(--text-muted)' }}>Group</th>
                      <th style={{ padding: '0.75rem 1rem', textAlign: 'left', width: '200px', color: 'var(--text-muted)' }}>Email</th>
                      <th style={{ padding: '0.75rem 1rem', textAlign: 'left', width: '160px', color: 'var(--text-muted)' }}>CC</th>
                      <th style={{ padding: '0.75rem 1rem', textAlign: 'left', width: '130px', color: 'var(--text-muted)' }}>Phone</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredImportPreview.map((record, idx) => {
                        let rowStyle = { borderBottom: '1px solid rgba(255,255,255,0.05)', transition: 'background 0.2s' };
                        if (record.status === 'duplicate') rowStyle.background = 'rgba(248, 113, 113, 0.05)';
                        if (record.status === 'missing_name') rowStyle.background = 'rgba(251, 191, 36, 0.05)';
                        
                        return (
                          <tr key={idx} style={rowStyle}>
                            <td style={{ padding: '0.6rem 1rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              <span style={{ color: record.status === 'missing_name' ? '#fbbf24' : 'inherit', fontWeight: record.status === 'missing_name' ? 600 : 400 }}>
                                {record.original_name || (record.status === 'missing_name' ? record.suggested_name : '—')}
                              </span>
                            </td>
                            <td style={{ padding: '0.6rem 1rem', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{record.group_of || '—'}</td>
                            <td style={{ padding: '0.6rem 1rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{record.original_email || '—'}</td>
                            <td style={{ padding: '0.6rem 1rem', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{record.cc || '—'}</td>
                            <td style={{ padding: '0.6rem 1rem', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{record.phone || '—'}</td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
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
              <button type="button" className="secondary-btn" onClick={() => { setImportPreview(null); setImportSearch(''); }}>Cancel</button>
              <button type="button" className="primary-btn" style={{ width: 'auto' }} onClick={executeImport}>
                Import Selected Records
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
