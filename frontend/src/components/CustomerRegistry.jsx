// Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useRegistry } from '../hooks/useRegistry';
import ConfirmDialog from './ConfirmDialog';

const API_BASE = '/api';

export default function CustomerRegistry({ onStatus, isActive }) {
  const handleRegistryError = useCallback(() => {
    onStatus('Failed to load registry.', 'error');
  }, [onStatus]);

  const {
    clients,
    loading: registryLoading,
    refreshRegistry,
    distinctGroups,
    groupCounts,
  } = useRegistry({ isActive, onError: handleRegistryError });

  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [newClient, setNewClient] = useState({
    name: '',
    email: '',
    cc: '',
    phone: '',
    group_of: '',
    birthday: '',
    anniversary: '',
    wishes_opt_out: 0,
  });
  const [busy, setBusy] = useState(false);
  const [editingClient, setEditingClient] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null); // null | { mode: 'single', client } | { mode: 'bulk', count }
  const [deleting, setDeleting] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [importPreview, setImportPreview] = useState(null);
  const [importOptions, setImportOptions] = useState({ extractNames: true, duplicateAction: 'skip' });
  const [importSearch, setImportSearch] = useState('');
  const [activeGroupDropdown, setActiveGroupDropdown] = useState(null); // null | 'add' | 'inline'
  const [inlineDropdownPos, setInlineDropdownPos] = useState(null);
  const [showWishColumns, setShowWishColumns] = useState(
    () => localStorage.getItem('registry_show_wish_columns') === 'true'
  );

  const toggleWishColumns = () => {
    setShowWishColumns((prev) => {
      const next = !prev;
      localStorage.setItem('registry_show_wish_columns', String(next));
      return next;
    });
  };

  const nameRef = useRef(null);
  const fileInputRef = useRef(null);
  const addGroupDropRef = useRef(null);
  const inlineGroupWrapRef = useRef(null);
  const inlineGroupMenuRef = useRef(null);

  const loading = registryLoading || busy;

  // Prune stale selectedIds whenever clients refreshes
  const validIdSet = useMemo(() => new Set(clients.map((c) => c.id)), [clients]);
  const activeSelectedIds = useMemo(
    () => selectedIds.filter((id) => validIdSet.has(id)),
    [selectedIds, validIdSet]
  );
  const selectedIdSet = useMemo(() => new Set(activeSelectedIds), [activeSelectedIds]);

  useEffect(() => {
    if (showModal && nameRef.current) nameRef.current.focus();
  }, [showModal]);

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
      if (
        activeGroupDropdown === 'inline' &&
        inlineGroupMenuRef.current &&
        inlineGroupMenuRef.current.contains(e.target)
      ) {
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

  // Escape closes Add Client / Import Preview modals
  useEffect(() => {
    if (!showModal && !importPreview) return;
    const handleEsc = (e) => {
      if (e.key === 'Escape' && !activeGroupDropdown) {
        if (importPreview) {
          setImportPreview(null);
          setImportSearch('');
        } else if (showModal) {
          setShowModal(false);
        }
      }
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [showModal, importPreview, activeGroupDropdown]);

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
    if (!newClient.name.trim()) {
      onStatus('Client name is required.', 'error');
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/registry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newClient),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.status === 'success') {
        onStatus(`${newClient.name} added to registry.`, 'success');
        setNewClient({
          name: '',
          email: '',
          cc: '',
          phone: '',
          group_of: '',
          birthday: '',
          anniversary: '',
          wishes_opt_out: 0,
        });
        setShowModal(false);
        setActiveGroupDropdown(null);
        await refreshRegistry();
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

    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/registry/import-csv/analyze`, {
        method: 'POST',
        body: formData,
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
      setBusy(false);
    }
  };

  const executeImport = async () => {
    if (!importPreview) return;
    setBusy(true);

    const payload = { create: [], update: [] };

    importPreview.forEach((record) => {
      let finalName = record.original_name;

      if (record.status === 'invalid') return;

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
        group_of: record.group_of,
        birthday: record.birthday || '',
        anniversary: record.anniversary || '',
        wishes_opt_out: record.wishes_opt_out ? 1 : 0,
      };

      if (record.status === 'duplicate') {
        if (importOptions.duplicateAction === 'overwrite') {
          payload.update.push({ ...clientData, id: record.existing_id });
        }
      } else {
        payload.create.push(clientData);
      }
    });

    if (payload.create.length === 0 && payload.update.length === 0) {
      onStatus('No records selected for import.', 'error');
      setImportPreview(null);
      setBusy(false);
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/registry/import-csv/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && data.status === 'success') {
        onStatus(data.message, 'success');
        setImportPreview(null);
        setImportSearch('');
        await refreshRegistry();
      } else {
        onStatus(data.detail || 'Failed to execute import.', 'error');
      }
    } catch {
      onStatus('Failed to execute import.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete || deleting) return;
    setDeleting(true);

    try {
      if (confirmDelete.mode === 'single') {
        const client = confirmDelete.client;
        const res = await fetch(`${API_BASE}/registry/${client.id}`, { method: 'DELETE' });
        if (!res.ok) throw new Error('Delete failed');
        onStatus(`${client.name} removed.`, 'success');
        setSelectedIds((prev) => prev.filter((id) => id !== client.id));
        setConfirmDelete(null);
        await refreshRegistry();
      } else if (confirmDelete.mode === 'bulk') {
        const res = await fetch(`${API_BASE}/registry/batch-delete`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids: activeSelectedIds }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.status === 'success') {
          onStatus(`Successfully deleted ${data.deleted_count} clients.`, 'success');
          setSelectedIds([]);
          setConfirmDelete(null);
          await refreshRegistry();
        } else {
          onStatus(data.detail || 'Failed to perform bulk deletion.', 'error');
        }
      }
    } catch {
      onStatus(
        confirmDelete.mode === 'single'
          ? 'Failed to delete client.'
          : 'Failed to perform bulk deletion.',
        'error'
      );
    } finally {
      setDeleting(false);
    }
  };

  const handleEdit = (client) => {
    setActiveGroupDropdown(null);
    setEditingClient({
      ...client,
      birthday: client.birthday || '',
      anniversary: client.anniversary || '',
      wishes_opt_out: client.wishes_opt_out ? 1 : 0,
    });
  };

  const handleSaveEdit = async () => {
    if (!editingClient.name.trim()) {
      onStatus('Client name is required.', 'error');
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/registry/${editingClient.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editingClient),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.status === 'success') {
        onStatus(`${editingClient.name} updated.`, 'success');
        setEditingClient(null);
        setActiveGroupDropdown(null);
        await refreshRegistry();
      } else {
        onStatus(data.detail || 'Failed to update client.', 'error');
      }
    } catch {
      onStatus('Failed to update client.', 'error');
    }
  };

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    if (!q) return clients;
    return clients.filter(
      (c) =>
        (c.name || '').toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q) ||
        (c.cc || '').toLowerCase().includes(q) ||
        (c.phone || '').toLowerCase().includes(q) ||
        (c.group_of || '').toLowerCase().includes(q)
    );
  }, [clients, search]);

  const toggleSelection = (id) => {
    setSelectedIds((prev) => {
      const pruned = prev.filter((item) => validIdSet.has(item));
      return pruned.includes(id) ? pruned.filter((i) => i !== id) : [...pruned, id];
    });
  };

  const toggleSelectAll = () => {
    const allFilteredSelected =
      filtered.length > 0 && filtered.every((c) => selectedIdSet.has(c.id));
    if (allFilteredSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filtered.map((c) => c.id));
    }
  };

  const exportSelected = () => {
    if (activeSelectedIds.length === 0) return;
    const selectedClients = clients.filter((c) => selectedIdSet.has(c.id));

    const headers = ['Name', 'Group', 'Email', 'CC', 'Phone', 'Birthday', 'Anniversary', 'Wishes Opt Out', 'Added At'];
    const rows = selectedClients.map((c) => [
      c.name,
      c.group_of || '',
      c.email || '',
      c.cc || '',
      c.phone || '',
      c.birthday || '',
      c.anniversary || '',
      c.wishes_opt_out ? 'Yes' : 'No',
      c.added_at || '',
    ]);

    const csvContent = [headers, ...rows]
      .map((r) => r.map((cell) => `"${String(cell ?? '').replaceAll('"', '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `registry_export_${new Date().toISOString().slice(0, 10)}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const filteredAddGroups = useMemo(() => {
    const q = (newClient.group_of || '').trim().toLowerCase();
    if (!q) return distinctGroups.slice(0, 8);
    return distinctGroups.filter((g) => g.toLowerCase().includes(q)).slice(0, 8);
  }, [distinctGroups, newClient.group_of]);

  const filteredInlineGroups = useMemo(() => {
    const q = (editingClient?.group_of || '').trim().toLowerCase();
    if (!q) return distinctGroups.slice(0, 8);
    return distinctGroups.filter((g) => g.toLowerCase().includes(q)).slice(0, 8);
  }, [distinctGroups, editingClient?.group_of]);

  const filteredImportPreview = useMemo(() => {
    if (!importPreview) return [];
    const iq = importSearch.toLowerCase();
    if (!iq) return importPreview;
    return importPreview.filter(
      (r) =>
        (r.original_name || '').toLowerCase().includes(iq) ||
        (r.original_email || '').toLowerCase().includes(iq) ||
        (r.cc || '').toLowerCase().includes(iq) ||
        (r.phone || '').toLowerCase().includes(iq) ||
        (r.group_of || '').toLowerCase().includes(iq)
    );
  }, [importPreview, importSearch]);

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((c) => selectedIdSet.has(c.id));

  return (
    <div className="animate-fade-in wide-page">
      <div className="page-header">
        <h1 className="page-title">Client Registry</h1>
        <p className="page-subtitle">Manage your client contacts for quick dispatch.</p>
      </div>

      {/* Toolbar */}
      <div className="registry-toolbar">
        <div className="registry-search-wrap">
          <span className="search-icon" aria-hidden="true">🔍</span>
          <input
            type="text"
            placeholder="Search by name, email, or phone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="registry-search"
            aria-label="Search clients"
          />
          {search && (
            <button
              type="button"
              className="search-clear"
              aria-label="Clear search"
              onClick={() => setSearch('')}
            >
              ✕
            </button>
          )}
        </div>
        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
          {activeSelectedIds.length > 0 && (
            <div className="bulk-actions animate-fade-in">
              <button
                type="button"
                className="secondary-btn danger-outline-btn"
                onClick={() => setConfirmDelete({ mode: 'bulk', count: activeSelectedIds.length })}
              >
                🗑 Delete ({activeSelectedIds.length})
              </button>
              <button type="button" className="secondary-btn" onClick={exportSelected}>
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
          <button type="button" className="secondary-btn" onClick={() => fileInputRef.current?.click()}>
            📥 Import CSV
          </button>
          <button type="button" className="primary-btn" style={{ width: 'auto' }} onClick={() => setShowModal(true)}>
            + Add Client
          </button>
        </div>
      </div>

      {/* Stats Bar */}
      <div className="registry-stats" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <span className="stat-chip">{clients.length} total</span>
          {search && (
            <span className="stat-chip accent">
              {filtered.length} match{filtered.length !== 1 ? 'es' : ''}
            </span>
          )}
        </div>
        <button
          type="button"
          className={`registry-col-toggle ${showWishColumns ? 'active' : ''}`}
          aria-pressed={showWishColumns}
          onClick={toggleWishColumns}
        >
          {showWishColumns ? 'Hide Wish Columns' : 'Show Wish Columns (Birthday / Anniv / Status)'}
        </button>
      </div>

      {/* Table */}
      {loading ? (
        <div className="glass-panel" style={{ padding: '3rem', textAlign: 'center' }}>
          <div className="spinner" style={{ margin: '0 auto 1rem' }} />
          <p className="text-muted">Loading registry...</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="glass-panel" style={{ padding: '3rem', textAlign: 'center' }}>
          <div style={{ fontSize: '3rem', marginBottom: '1rem', opacity: 0.3 }} aria-hidden="true">📋</div>
          <p className="text-muted">
            {search ? 'No clients match your search.' : 'No clients yet. Add your first one!'}
          </p>
        </div>
      ) : (
        <div className="registry-table-wrap glass-panel no-pop">
          <table className={`registry-table ${showWishColumns ? 'registry-table--with-wishes' : ''}`}>
            <thead>
              <tr>
                <th className="registry-col-check">
                  <input
                    type="checkbox"
                    aria-label="Select all visible clients"
                    checked={allFilteredSelected}
                    onChange={toggleSelectAll}
                    className="registry-checkbox"
                  />
                </th>
                <th className="registry-col-name">Name</th>
                <th className="registry-col-group">Group</th>
                <th className="registry-col-email">Email</th>
                <th className="registry-col-cc">CC</th>
                <th className="registry-col-phone">Phone</th>
                {showWishColumns && (
                  <>
                    <th className="registry-col-date">Birthday</th>
                    <th className="registry-col-date">Anniversary</th>
                    <th className="registry-col-wishes">Wishes</th>
                  </>
                )}
                <th className="registry-col-added">Added</th>
                <th className="registry-col-actions">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((client) =>
                editingClient && editingClient.id === client.id ? (
                  <tr key={client.id} className="registry-row editing-row">
                    <td className="registry-cell registry-col-check"></td>
                    <td className="registry-cell registry-col-name">
                      <div className="name-cell">
                        <span className="client-avatar">
                          {(editingClient.name || '?').charAt(0).toUpperCase()}
                        </span>
                        <input
                          type="text"
                          value={editingClient.name || ''}
                          onChange={(e) => setEditingClient({ ...editingClient, name: e.target.value })}
                          className="inline-edit-input"
                          aria-label="Edit client name"
                        />
                      </div>
                    </td>
                    <td className="registry-cell registry-col-group">
                      <div className="autocomplete-wrapper" ref={inlineGroupWrapRef}>
                        <input
                          type="text"
                          value={editingClient.group_of || ''}
                          onChange={(e) => {
                            setEditingClient({ ...editingClient, group_of: e.target.value });
                            openInlineGroupDropdown();
                          }}
                          onFocus={openInlineGroupDropdown}
                          className="inline-edit-input"
                          placeholder="Group"
                          autoComplete="off"
                          aria-label="Edit client group"
                        />
                      </div>
                    </td>
                    <td className="registry-cell registry-col-email">
                      <input
                        type="email"
                        value={editingClient.email || ''}
                        onChange={(e) => setEditingClient({ ...editingClient, email: e.target.value })}
                        className="inline-edit-input"
                        aria-label="Edit client email"
                      />
                    </td>
                    <td className="registry-cell registry-col-cc">
                      <input
                        type="text"
                        value={editingClient.cc || ''}
                        onChange={(e) => setEditingClient({ ...editingClient, cc: e.target.value })}
                        className="inline-edit-input"
                        aria-label="Edit client CC"
                      />
                    </td>
                    <td className="registry-cell registry-col-phone">
                      <input
                        type="text"
                        value={editingClient.phone || ''}
                        onChange={(e) => setEditingClient({ ...editingClient, phone: e.target.value })}
                        className="inline-edit-input"
                        aria-label="Edit client phone"
                      />
                    </td>
                    {showWishColumns && (
                      <>
                        <td className="registry-cell registry-col-date">
                          <input
                            type="text"
                            value={editingClient.birthday || ''}
                            onChange={(e) => setEditingClient({ ...editingClient, birthday: e.target.value })}
                            className="inline-edit-input"
                            placeholder="YYYY-MM-DD or MM-DD"
                            aria-label="Edit client birthday"
                          />
                        </td>
                        <td className="registry-cell registry-col-date">
                          <input
                            type="text"
                            value={editingClient.anniversary || ''}
                            onChange={(e) => setEditingClient({ ...editingClient, anniversary: e.target.value })}
                            className="inline-edit-input"
                            placeholder="YYYY-MM-DD or MM-DD"
                            aria-label="Edit client anniversary"
                          />
                        </td>
                        <td className="registry-cell registry-col-wishes">
                          <label className="inline-optout-label">
                            <input
                              type="checkbox"
                              checked={Boolean(editingClient.wishes_opt_out)}
                              onChange={(e) =>
                                setEditingClient({ ...editingClient, wishes_opt_out: e.target.checked ? 1 : 0 })
                              }
                              className="registry-checkbox"
                              aria-label="Opt out of wishes"
                            />
                            <span>Opt out</span>
                          </label>
                        </td>
                      </>
                    )}
                    <td className="registry-cell registry-col-added date-cell">
                      {client.added_at
                        ? new Date(client.added_at).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: '2-digit',
                          })
                        : '—'}
                    </td>
                    <td className="registry-cell registry-col-actions">
                      <div style={{ display: 'flex', gap: '0.25rem', justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          className="icon-btn status-text-success"
                          onClick={handleSaveEdit}
                          title="Save changes"
                          aria-label="Save changes"
                        >
                          ✔
                        </button>
                        <button
                          type="button"
                          className="icon-btn status-text-danger"
                          onClick={() => {
                            setEditingClient(null);
                            setActiveGroupDropdown(null);
                          }}
                          title="Cancel edit"
                          aria-label="Cancel edit"
                        >
                          ✕
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  <tr
                    key={client.id}
                    className={`registry-row ${selectedIdSet.has(client.id) ? 'selected' : ''}`}
                  >
                    <td className="registry-cell registry-col-check">
                      <input
                        type="checkbox"
                        aria-label={`Select ${client.name}`}
                        checked={selectedIdSet.has(client.id)}
                        onChange={() => toggleSelection(client.id)}
                        className="registry-checkbox"
                      />
                    </td>
                    <td
                      className="registry-cell registry-col-name"
                      onClick={() => toggleSelection(client.id)}
                      style={{ cursor: 'pointer' }}
                    >
                      <div className="name-cell">
                        <span className="client-avatar">{(client.name || '?').charAt(0).toUpperCase()}</span>
                        <span className="name-cell-text">
                          {client.name}
                          {!showWishColumns &&
                            (client.birthday || client.anniversary || client.wishes_opt_out) && (
                              <span className="name-meta-icons">
                                {client.birthday && (
                                  <span title={`Birthday: ${client.birthday}`} aria-label={`Birthday ${client.birthday}`}>
                                    🎂
                                  </span>
                                )}
                                {client.anniversary && (
                                  <span title={`Anniversary: ${client.anniversary}`} aria-label={`Anniversary ${client.anniversary}`}>
                                    🎉
                                  </span>
                                )}
                                {Boolean(client.wishes_opt_out) && (
                                  <span title="Opted out of wishes" aria-label="Opted out of wishes">
                                    🔕
                                  </span>
                                )}
                              </span>
                            )}
                        </span>
                      </div>
                    </td>
                    <td className="registry-cell registry-col-group">{client.group_of || <span className="text-muted">—</span>}</td>
                    <td className="registry-cell registry-col-email">{client.email || <span className="text-muted">—</span>}</td>
                    <td className="registry-cell registry-col-cc">{client.cc || <span className="text-muted">—</span>}</td>
                    <td className="registry-cell registry-col-phone">{client.phone || <span className="text-muted">—</span>}</td>
                    {showWishColumns && (
                      <>
                        <td className="registry-cell registry-col-date date-cell">{client.birthday || <span className="text-muted">—</span>}</td>
                        <td className="registry-cell registry-col-date date-cell">{client.anniversary || <span className="text-muted">—</span>}</td>
                        <td className="registry-cell registry-col-wishes">
                          {client.wishes_opt_out ? (
                            <span className="stat-chip status-badge--danger">Opted Out</span>
                          ) : (
                            <span className="registry-wishes-quiet">Active</span>
                          )}
                        </td>
                      </>
                    )}
                    <td className="registry-cell registry-col-added date-cell">
                      {client.added_at
                        ? new Date(client.added_at).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: '2-digit',
                          })
                        : '—'}
                    </td>
                    <td className="registry-cell registry-col-actions">
                      <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          className="icon-btn row-action-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleEdit(client);
                          }}
                          title="Edit client"
                          aria-label={`Edit ${client.name}`}
                        >
                          ✏️
                        </button>
                        <button
                          type="button"
                          className="icon-btn row-action-btn row-action-btn--danger delete-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDelete({ mode: 'single', client });
                          }}
                          title="Remove client"
                          aria-label={`Remove ${client.name}`}
                        >
                          🗑
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Fixed-position Group Autocomplete for Inline Table Editing */}
      {editingClient &&
        activeGroupDropdown === 'inline' &&
        inlineDropdownPos &&
        filteredInlineGroups.length > 0 && (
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
            {filteredInlineGroups.map((g) => (
              <div
                key={`inline-grp-${g}`}
                className="autocomplete-item"
                onMouseDown={(e) => {
                  e.preventDefault();
                  setEditingClient((prev) => (prev ? { ...prev, group_of: g } : prev));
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

      {/* Unified Single & Bulk Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(confirmDelete)}
        icon="🗑️"
        title={
          confirmDelete?.mode === 'bulk'
            ? `Delete ${confirmDelete.count} Selected Clients?`
            : 'Remove Client Record?'
        }
        message={
          confirmDelete?.mode === 'bulk' ? (
            <>
              Are you sure you want to permanently remove <strong>{confirmDelete.count}</strong> selected clients from your registry?
            </>
          ) : confirmDelete?.client ? (
            <>
              Are you sure you want to remove <strong>{confirmDelete.client.name}</strong> from your registry?
            </>
          ) : (
            ''
          )
        }
        confirmLabel={confirmDelete?.mode === 'bulk' ? `Delete (${confirmDelete.count})` : 'Yes, Delete'}
        cancelLabel="Cancel"
        variant="danger"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDelete(null)}
      />

      {/* Add Client Modal */}
      {showModal && (
        <div
          className="modal-overlay"
          onClick={() => {
            setShowModal(false);
            setActiveGroupDropdown(null);
          }}
        >
          <div className="modal-form glass-panel no-pop animate-fade-in" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginBottom: '0.5rem' }}>Add New Client</h2>
            <p className="text-muted" style={{ marginBottom: '1.5rem', fontSize: '0.85rem' }}>
              This client will appear in the dispatch autocomplete.
            </p>

            <div className="form-group">
              <label htmlFor="add-client-name">Client Name *</label>
              <input
                id="add-client-name"
                ref={nameRef}
                type="text"
                value={newClient.name}
                onChange={(e) => setNewClient({ ...newClient, name: e.target.value })}
                placeholder="e.g. Acme Corp"
              />
            </div>
            <div className="form-group">
              <label htmlFor="add-client-email">Email Address</label>
              <input
                id="add-client-email"
                type="email"
                value={newClient.email}
                onChange={(e) => setNewClient({ ...newClient, email: e.target.value })}
                placeholder="e.g. accounts@acme.com"
              />
            </div>
            <div className="form-group">
              <label htmlFor="add-client-cc">CC Email (Carbon Copy)</label>
              <input
                id="add-client-cc"
                type="text"
                value={newClient.cc}
                onChange={(e) => setNewClient({ ...newClient, cc: e.target.value })}
                placeholder="e.g. manager@acme.com"
              />
            </div>
            <div className="form-group">
              <label htmlFor="add-client-phone">Phone Number</label>
              <input
                id="add-client-phone"
                type="text"
                value={newClient.phone}
                onChange={(e) => setNewClient({ ...newClient, phone: e.target.value })}
                placeholder="e.g. +91 9876543210"
              />
            </div>
            <div className="form-group" ref={addGroupDropRef}>
              <label htmlFor="add-client-group">Group / Parent Company</label>
              <div className="autocomplete-wrapper">
                <input
                  id="add-client-group"
                  type="text"
                  value={newClient.group_of}
                  onChange={(e) => {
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
                    {filteredAddGroups.map((g) => (
                      <div
                        key={`add-grp-${g}`}
                        className="autocomplete-item"
                        onClick={() => {
                          setNewClient((prev) => ({ ...prev, group_of: g }));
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

            <div className="grid-2">
              <div className="form-group">
                <label htmlFor="add-client-birthday">Birthday</label>
                <input
                  id="add-client-birthday"
                  type="text"
                  value={newClient.birthday}
                  onChange={(e) => setNewClient({ ...newClient, birthday: e.target.value })}
                  placeholder="YYYY-MM-DD or MM-DD"
                />
              </div>
              <div className="form-group">
                <label htmlFor="add-client-anniversary">Anniversary</label>
                <input
                  id="add-client-anniversary"
                  type="text"
                  value={newClient.anniversary}
                  onChange={(e) => setNewClient({ ...newClient, anniversary: e.target.value })}
                  placeholder="YYYY-MM-DD or MM-DD"
                />
              </div>
            </div>
            <div className="form-group">
              <label className="dm-checkbox-label">
                <input
                  type="checkbox"
                  checked={Boolean(newClient.wishes_opt_out)}
                  onChange={(e) =>
                    setNewClient({ ...newClient, wishes_opt_out: e.target.checked ? 1 : 0 })
                  }
                />
                <span>Opt out of automated &amp; bulk wishes</span>
              </label>
            </div>

            <div className="modal-actions">
              <button
                type="button"
                className="secondary-btn"
                onClick={() => {
                  setShowModal(false);
                  setActiveGroupDropdown(null);
                }}
              >
                Cancel
              </button>
              <button type="button" className="primary-btn" style={{ width: 'auto' }} onClick={handleAdd}>
                Save Client
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Import Preview Modal */}
      {importPreview && (
        <div
          className="modal-overlay"
          onClick={() => {
            setImportPreview(null);
            setImportSearch('');
          }}
        >
          <div
            className="modal-form glass-panel no-pop animate-fade-in"
            style={{ maxWidth: 'min(1120px, 95vw)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 style={{ marginBottom: '0.5rem' }}>Import Analysis</h2>
            <p className="text-muted" style={{ marginBottom: '1.5rem', fontSize: '0.85rem' }}>
              We've analyzed your CSV. Please select how to handle the following scenarios:
            </p>

            <div className="import-summary-card">
              <div className="import-summary-grid">
                <div>
                  <div className="import-summary-label">Total</div>
                  <div className="import-summary-value">{importPreview.length}</div>
                </div>
                <div>
                  <div className="import-summary-label">Ready</div>
                  <div className="import-summary-value status-text-success">
                    {importPreview.filter((r) => r.status === 'valid').length}
                  </div>
                </div>
                <div>
                  <div className="import-summary-label">Missing</div>
                  <div className="import-summary-value status-text-warning">
                    {importPreview.filter((r) => r.status === 'missing_name').length}
                  </div>
                </div>
                <div>
                  <div className="import-summary-label">Duplicates</div>
                  <div className="import-summary-value status-text-danger">
                    {importPreview.filter((r) => r.status === 'duplicate').length}
                  </div>
                </div>
              </div>
            </div>

            <div style={{ marginBottom: '1.5rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                <p style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-light)' }}>Data Preview:</p>
                <div style={{ position: 'relative' }}>
                  <span
                    style={{ position: 'absolute', left: '8px', top: '50%', transform: 'translateY(-50%)', fontSize: '0.7rem', opacity: 0.6 }}
                    aria-hidden="true"
                  >
                    🔍
                  </span>
                  <input
                    type="text"
                    placeholder="Search preview..."
                    className="import-preview-search"
                    value={importSearch}
                    onChange={(e) => setImportSearch(e.target.value)}
                  />
                </div>
              </div>
              <div className="import-preview-wrap">
                <table className="import-preview-table">
                  <thead>
                    <tr>
                      <th style={{ width: '175px' }}>Name</th>
                      <th style={{ width: '100px' }}>Group</th>
                      <th style={{ width: '185px' }}>Email</th>
                      <th style={{ width: '145px' }}>CC</th>
                      <th style={{ width: '120px' }}>Phone</th>
                      <th style={{ width: '110px' }}>Birthday</th>
                      <th style={{ width: '110px' }}>Anniversary</th>
                      <th style={{ width: '115px' }}>Wishes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredImportPreview.map((record, idx) => {
                      const rowClass =
                        record.status === 'duplicate'
                          ? 'import-row--duplicate'
                          : record.status === 'missing_name'
                            ? 'import-row--missing'
                            : '';

                      return (
                        <tr key={idx} className={rowClass}>
                          <td>
                            <span className={record.status === 'missing_name' ? 'status-text-warning' : ''} style={{ fontWeight: record.status === 'missing_name' ? 600 : 400 }}>
                              {record.original_name ||
                                (record.status === 'missing_name' ? record.suggested_name : '—')}
                            </span>
                          </td>
                          <td className="text-muted">{record.group_of || '—'}</td>
                          <td>{record.original_email || '—'}</td>
                          <td className="text-muted">{record.cc || '—'}</td>
                          <td className="text-muted">{record.phone || '—'}</td>
                          <td className="text-muted">{record.birthday || '—'}</td>
                          <td className="text-muted">{record.anniversary || '—'}</td>
                          <td>
                            {record.wishes_opt_out ? (
                              <span className="stat-chip status-badge--danger">Opted Out</span>
                            ) : (
                              <span className="stat-chip status-badge--success">Active</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {importPreview.some((r) => r.status === 'missing_name') && (
              <div className="form-group">
                <label className="dm-checkbox-label">
                  <input
                    type="checkbox"
                    checked={importOptions.extractNames}
                    onChange={(e) => setImportOptions({ ...importOptions, extractNames: e.target.checked })}
                  />
                  <span>Extract missing names from email addresses (e.g. 'john' from 'john@doe.com')</span>
                </label>
              </div>
            )}

            {importPreview.some((r) => r.status === 'duplicate') && (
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
                      <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        Do not import or change existing clients.
                      </p>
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
                      <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        Update existing clients with the data from CSV.
                      </p>
                    </div>
                  </label>
                </div>
              </div>
            )}

            <div className="modal-actions">
              <button
                type="button"
                className="secondary-btn"
                onClick={() => {
                  setImportPreview(null);
                  setImportSearch('');
                }}
              >
                Cancel
              </button>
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
