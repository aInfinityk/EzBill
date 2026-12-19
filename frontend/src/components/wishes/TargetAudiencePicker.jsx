// Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
import { useMemo, useState } from 'react';

function isClientEligible(client) {
  const email = (client?.email || '').trim();
  return Boolean(email && email.includes('@') && Number(client?.wishes_opt_out || 0) !== 1);
}

export default function TargetAudiencePicker({
  clients,
  distinctGroups,
  groupCounts,
  targetMode,
  onTargetModeChange,
  selectedGroups,
  onSelectedGroupsChange,
  selectedClientIds,
  onSelectedClientIdsChange,
  idPrefix = 'audience',
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [showSelectedOnly, setShowSelectedOnly] = useState(false);

  const selectedGroupSet = useMemo(() => new Set(selectedGroups), [selectedGroups]);
  const selectedClientSet = useMemo(() => new Set(selectedClientIds), [selectedClientIds]);

  const audienceStats = useMemo(() => {
    let eligible = 0;
    let optedOut = 0;
    let missingEmail = 0;
    const eligibleByGroup = new Map();

    clients.forEach((c) => {
      const email = (c?.email || '').trim();
      const hasEmail = Boolean(email && email.includes('@'));
      const isOptedOut = Number(c?.wishes_opt_out || 0) === 1;
      const g = (c?.group_of || '').trim();
      if (isOptedOut) {
        optedOut += 1;
      } else if (!hasEmail) {
        missingEmail += 1;
      } else {
        eligible += 1;
        if (g) eligibleByGroup.set(g, (eligibleByGroup.get(g) || 0) + 1);
      }
    });

    return { eligible, optedOut, missingEmail, eligibleByGroup };
  }, [clients]);

  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return distinctGroups.filter((g) => {
      if (showSelectedOnly && !selectedGroupSet.has(g)) return false;
      if (q && !g.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [distinctGroups, searchQuery, showSelectedOnly, selectedGroupSet]);

  const filteredClients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return clients.filter((c) => {
      if (showSelectedOnly && !selectedClientSet.has(c.id)) return false;
      if (!q) return true;
      return (
        (c.name || '').toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q) ||
        (c.group_of || '').toLowerCase().includes(q)
      );
    });
  }, [clients, searchQuery, showSelectedOnly, selectedClientSet]);

  const switchMode = (nextMode) => {
    if (nextMode === targetMode) return;
    setSearchQuery('');
    setShowSelectedOnly(false);
    onTargetModeChange(nextMode);
  };

  const toggleGroup = (g) => {
    onSelectedGroupsChange((prev) =>
      prev.includes(g) ? prev.filter((item) => item !== g) : [...prev, g]
    );
  };

  const toggleClient = (id) => {
    onSelectedClientIdsChange((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSelectVisibleGroups = () => {
    if (filteredGroups.length === 0) return;
    onSelectedGroupsChange((prev) => {
      const merged = new Set(prev);
      filteredGroups.forEach((g) => merged.add(g));
      return Array.from(merged);
    });
  };

  const handleSelectVisibleClients = () => {
    if (filteredClients.length === 0) return;
    onSelectedClientIdsChange((prev) => {
      const merged = new Set(prev);
      filteredClients.forEach((c) => merged.add(c.id));
      return Array.from(merged);
    });
  };

  const selectedClientObjects = useMemo(() => {
    if (selectedClientIds.length === 0) return [];
    const byId = new Map(clients.map((c) => [c.id, c]));
    return selectedClientIds.map((id) => byId.get(id)).filter(Boolean);
  }, [clients, selectedClientIds]);

  const groupsLabel =
    selectedGroups.length > 0
      ? `Client Groups (${selectedGroups.length} selected)`
      : `Client Groups (${distinctGroups.length})`;

  const clientsLabel =
    selectedClientIds.length > 0
      ? `Select Clients (${selectedClientIds.length} selected)`
      : 'Select Clients';

  return (
    <div className="form-group">
      <label id={`${idPrefix}-label`}>Target Audience</label>

      {/* Segmented mode control (distinct visual hierarchy from primary CTAs) */}
      <div className="audience-segmented" role="tablist" aria-labelledby={`${idPrefix}-label`}>
        <button
          type="button"
          role="tab"
          aria-selected={targetMode === 'all'}
          className={`audience-seg-btn ${targetMode === 'all' ? 'active' : ''}`}
          onClick={() => switchMode('all')}
        >
          All Eligible ({audienceStats.eligible})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={targetMode === 'groups'}
          className={`audience-seg-btn ${targetMode === 'groups' ? 'active' : ''}`}
          onClick={() => switchMode('groups')}
        >
          {groupsLabel}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={targetMode === 'clients'}
          className={`audience-seg-btn ${targetMode === 'clients' ? 'active' : ''}`}
          onClick={() => switchMode('clients')}
        >
          {clientsLabel}
        </button>
      </div>

      {targetMode === 'all' && (
        <p className="text-muted audience-all-hint">
          Targets <strong>{audienceStats.eligible}</strong> eligible client
          {audienceStats.eligible === 1 ? '' : 's'} with a valid email
          {audienceStats.optedOut > 0 || audienceStats.missingEmail > 0 ? (
            <>
              {' '}
              (excludes{' '}
              {[
                audienceStats.optedOut > 0 ? `${audienceStats.optedOut} opted out` : null,
                audienceStats.missingEmail > 0
                  ? `${audienceStats.missingEmail} missing email`
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')}
              )
            </>
          ) : (
            '.'
          )}
        </p>
      )}

      {targetMode === 'groups' && (
        <div className="audience-picker-panel">
          {selectedGroups.length > 0 && (
            <div className="audience-selected-strip" aria-label="Selected groups">
              {selectedGroups.map((g) => (
                <button
                  key={g}
                  type="button"
                  className="audience-chip"
                  onClick={() => toggleGroup(g)}
                  title={`Remove ${g}`}
                >
                  <span>
                    {g} <span className="audience-chip-count">({groupCounts.get(g) || 0})</span>
                  </span>
                  <span className="audience-chip-x" aria-hidden="true">
                    ×
                  </span>
                </button>
              ))}
              <button
                type="button"
                className="audience-clear-link"
                onClick={() => onSelectedGroupsChange([])}
              >
                Clear all
              </button>
            </div>
          )}

          <div className="audience-toolbar">
            <input
              type="text"
              className="audience-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search ${distinctGroups.length} group${distinctGroups.length === 1 ? '' : 's'}...`}
              aria-label="Filter client groups"
            />
            <div className="audience-toolbar-actions">
              <button
                type="button"
                className={`audience-mini-btn ${showSelectedOnly ? 'active' : ''}`}
                onClick={() => setShowSelectedOnly((prev) => !prev)}
                disabled={selectedGroups.length === 0 && !showSelectedOnly}
              >
                Selected ({selectedGroups.length})
              </button>
              <button
                type="button"
                className="audience-mini-btn"
                onClick={handleSelectVisibleGroups}
                disabled={filteredGroups.length === 0}
              >
                Select visible
              </button>
              <button
                type="button"
                className="audience-mini-btn"
                onClick={() => {
                  setShowSelectedOnly(false);
                  onSelectedGroupsChange([]);
                }}
                disabled={selectedGroups.length === 0}
              >
                Clear
              </button>
            </div>
          </div>

          <div className="audience-list" role="group" aria-label="Client group checklist">
            {distinctGroups.length === 0 ? (
              <p className="text-muted audience-empty">No groups found in your Client Registry.</p>
            ) : filteredGroups.length === 0 ? (
              <p className="text-muted audience-empty">No groups match your filter.</p>
            ) : (
              filteredGroups.map((g) => {
                const checked = selectedGroupSet.has(g);
                const total = groupCounts.get(g) || 0;
                const elig = audienceStats.eligibleByGroup.get(g) || 0;
                return (
                  <label key={g} className={`audience-row ${checked ? 'is-checked' : ''}`}>
                    <input
                      type="checkbox"
                      className="registry-checkbox"
                      checked={checked}
                      onChange={() => toggleGroup(g)}
                    />
                    <span className="audience-row-main">{g}</span>
                    <span className="audience-row-meta">
                      {elig < total ? `${elig} eligible / ${total}` : `${total} member${total === 1 ? '' : 's'}`}
                    </span>
                  </label>
                );
              })
            )}
          </div>
        </div>
      )}

      {targetMode === 'clients' && (
        <div className="audience-picker-panel">
          {selectedClientObjects.length > 0 && (
            <div className="audience-selected-strip" aria-label="Selected clients">
              {selectedClientObjects.slice(0, 12).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="audience-chip"
                  onClick={() => toggleClient(c.id)}
                  title={`Remove ${c.name}`}
                >
                  <span>{c.name}</span>
                  <span className="audience-chip-x" aria-hidden="true">
                    ×
                  </span>
                </button>
              ))}
              {selectedClientObjects.length > 12 && (
                <span className="stat-chip">+{selectedClientObjects.length - 12} more</span>
              )}
              <button
                type="button"
                className="audience-clear-link"
                onClick={() => onSelectedClientIdsChange([])}
              >
                Clear all
              </button>
            </div>
          )}

          <div className="audience-toolbar">
            <input
              type="text"
              className="audience-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search clients by name, email, or group..."
              aria-label="Filter clients to target"
            />
            <div className="audience-toolbar-actions">
              <button
                type="button"
                className={`audience-mini-btn ${showSelectedOnly ? 'active' : ''}`}
                onClick={() => setShowSelectedOnly((prev) => !prev)}
                disabled={selectedClientIds.length === 0 && !showSelectedOnly}
              >
                Selected ({selectedClientIds.length})
              </button>
              <button
                type="button"
                className="audience-mini-btn"
                onClick={handleSelectVisibleClients}
                disabled={filteredClients.length === 0}
              >
                Select visible
              </button>
              <button
                type="button"
                className="audience-mini-btn"
                onClick={() => {
                  setShowSelectedOnly(false);
                  onSelectedClientIdsChange([]);
                }}
                disabled={selectedClientIds.length === 0}
              >
                Clear
              </button>
            </div>
          </div>

          <div className="audience-list" role="group" aria-label="Client checklist">
            {clients.length === 0 ? (
              <p className="text-muted audience-empty">No clients found in your Registry.</p>
            ) : filteredClients.length === 0 ? (
              <p className="text-muted audience-empty">No clients match your filter.</p>
            ) : (
              filteredClients.map((c) => {
                const checked = selectedClientSet.has(c.id);
                const optedOut = Number(c.wishes_opt_out || 0) === 1;
                const noEmail = !((c.email || '').trim().includes('@'));
                const eligible = isClientEligible(c);
                return (
                  <label
                    key={c.id}
                    className={`audience-row ${checked ? 'is-checked' : ''} ${!eligible ? 'is-muted' : ''}`}
                  >
                    <input
                      type="checkbox"
                      className="registry-checkbox"
                      checked={checked}
                      onChange={() => toggleClient(c.id)}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="audience-row-main">
                        {c.name}{' '}
                        {c.group_of && (
                          <span className="text-muted" style={{ fontSize: '0.74rem', fontWeight: 400 }}>
                            ({c.group_of})
                          </span>
                        )}
                      </div>
                      <div className="text-muted" style={{ fontSize: '0.74rem' }}>
                        {c.email || 'No email'}
                      </div>
                    </div>
                    {optedOut && <span className="stat-chip status-badge--danger">Opted Out</span>}
                    {!optedOut && noEmail && (
                      <span className="stat-chip status-badge--warning">No Email</span>
                    )}
                  </label>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
