// Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  COMPLETE_EMAIL_RE,
  parseEmailList,
  getActiveCcSegment,
  replaceActiveCcSegment,
  appendEmailsToCc,
  interpolateTemplate,
} from '../utils/emailHelpers';
import { useRegistry } from '../hooks/useRegistry';
import { useRecipientSuggestions } from '../hooks/useRecipientSuggestions';
import SmartAutocompleteInput from './dispatch/SmartAutocompleteInput';
import { ToGhostSuggestionsRow, CcGhostSuggestionsRow } from './dispatch/GhostSuggestionsRow';
import { NewClientPromptModal, UpdateClientPromptModal } from './dispatch/ClientPrompts';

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
  const [isCustomized, setIsCustomized] = useState(false);
  const [showUpdatePrompt, setShowUpdatePrompt] = useState(false);
  const [diffData, setDiffData] = useState(null);
  const [ccAction, setCcAction] = useState('append');
  const [updateFields, setUpdateFields] = useState({ email: true, phone: true, group_of: true });
  const [existingClientRecord, setExistingClientRecord] = useState(null);
  const [showSavePrompt, setShowSavePrompt] = useState(false);

  const fileInputRef = useRef(null);
  const nameDropRef = useRef(null);
  const emailDropRef = useRef(null);
  const ccDropRef = useRef(null);
  const groupDropRef = useRef(null);

  // Autocomplete & Group filter state
  const [nameQuery, setNameQuery] = useState('');
  const [emailQuery, setEmailQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState('');
  const [activeDropdown, setActiveDropdown] = useState(null); // null | 'group' | 'name' | 'email' | 'cc'

  const {
    clients: registry,
    refreshRegistry,
    distinctGroups,
    groupCounts,
    groupMembersByName,
    groupCanonicalByLower,
  } = useRegistry({ isActive });

  const { associatedSuggestions, recentRecipients } = useRecipientSuggestions({
    isActive,
    email: receiverEmail,
    name: receiverName,
    group: groupFilter,
  });

  // Close active dropdown on outside click
  useEffect(() => {
    const handleMouseDown = (e) => {
      const insideAny = [nameDropRef, emailDropRef, ccDropRef, groupDropRef].some(
        (ref) => ref.current && ref.current.contains(e.target)
      );
      if (!insideAny) setActiveDropdown(null);
    };
    document.addEventListener('mousedown', handleMouseDown);
    return () => document.removeEventListener('mousedown', handleMouseDown);
  }, []);

  // Derived active sender and template (falls back cleanly when settings load or sender changes)
  const sendersList = useMemo(() => settings?.senders || [], [settings]);
  const effectiveSenderId = useMemo(() => {
    if (senderId && sendersList.some((s) => s.id === senderId)) return senderId;
    return sendersList[0]?.id || '';
  }, [senderId, sendersList]);

  const currentSender = useMemo(
    () => sendersList.find((s) => s.id === effectiveSenderId),
    [sendersList, effectiveSenderId]
  );

  const availableTemplates = useMemo(
    () =>
      (settings?.master_bill_types || []).filter((bt) =>
        currentSender?.assigned_template_ids?.includes(bt.id)
      ),
    [settings, currentSender]
  );

  const effectiveBillTypeId = useMemo(() => {
    if (billTypeId && availableTemplates.some((bt) => bt.id === billTypeId)) return billTypeId;
    return availableTemplates[0]?.id || '';
  }, [billTypeId, availableTemplates]);

  const currentBillType = useMemo(
    () => availableTemplates.find((b) => b.id === effectiveBillTypeId),
    [availableTemplates, effectiveBillTypeId]
  );

  const currentCompany = currentSender?.company_name || 'EzBill';
  const templateCompany = currentSender?.company_name || 'RAJANI & CO.';

  // --- Autocomplete datasets ---
  const filteredGroups = useMemo(() => {
    const q = groupFilter.trim().toLowerCase();
    if (!q) return distinctGroups.slice(0, 10);
    return distinctGroups.filter((g) => g.toLowerCase().includes(q)).slice(0, 10);
  }, [distinctGroups, groupFilter]);

  const groupFilteredRegistry = useMemo(() => {
    if (!groupFilter.trim()) return registry;
    const gf = groupFilter.trim().toLowerCase();
    return registry.filter((c) => (c.group_of || '').trim().toLowerCase() === gf);
  }, [registry, groupFilter]);

  const groupMembers = useMemo(
    () => (groupFilter.trim() ? groupFilteredRegistry.slice(0, 8) : []),
    [groupFilter, groupFilteredRegistry]
  );

  const nameMatchingGroups = useMemo(() => {
    const q = nameQuery.trim().toLowerCase();
    if (!q) return [];
    const activeGf = groupFilter.trim().toLowerCase();
    return distinctGroups
      .filter((g) => g.toLowerCase().includes(q) && g.toLowerCase() !== activeGf)
      .slice(0, 3);
  }, [distinctGroups, nameQuery, groupFilter]);

  const { filteredByName, recentByName } = useMemo(() => {
    const q = nameQuery.trim().toLowerCase().replace(/\s+/g, ' ');
    if (!q) return { filteredByName: [], recentByName: [] };

    const scoreClient = (c, inActiveGroup) => {
      const n = (c.name || '').trim().toLowerCase();
      const e = (c.email || '').trim().toLowerCase();
      const g = (c.group_of || '').trim().toLowerCase();
      const groupBoost = inActiveGroup ? 0 : 10;
      if (n.startsWith(q)) return 0 + groupBoost;
      if (n.includes(` ${q}`)) return 1 + groupBoost;
      if (n.includes(q)) return 2 + groupBoost;
      if (e.includes(q)) return 3 + groupBoost;
      if (g.includes(q)) return 4 + groupBoost;
      return -1;
    };

    const activeGf = groupFilter.trim().toLowerCase();
    const scored = [];
    for (const c of registry) {
      const inActiveGroup = !activeGf || (c.group_of || '').trim().toLowerCase() === activeGf;
      const s = scoreClient(c, inActiveGroup);
      if (s !== -1) scored.push({ client: c, score: s });
    }
    scored.sort((a, b) => a.score - b.score || (a.client.name || '').localeCompare(b.client.name || ''));
    const clients = scored.slice(0, 8).map((item) => item.client);

    const seenKeys = new Set(
      clients.map((c) => (c.email || c.name || '').trim().toLowerCase()).filter(Boolean)
    );
    const recents = [];
    for (const r of recentRecipients) {
      const rn = (r.name || '').trim();
      const re = (r.email || '').trim();
      if (!rn && !re) continue;
      if (rn.toLowerCase().includes(q) || re.toLowerCase().includes(q)) {
        const key = (re || rn).toLowerCase();
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          recents.push(r);
          if (recents.length >= 3) break;
        }
      }
    }

    return { filteredByName: clients, recentByName: recents };
  }, [groupFilter, registry, recentRecipients, nameQuery]);

  const emailDropdownData = useMemo(() => {
    const q = emailQuery.trim().toLowerCase();
    const seenEmails = new Set();
    const direct = [];
    const fromGroups = [];
    const recent = [];

    if (!q) {
      if (groupFilter.trim()) {
        for (const c of groupFilteredRegistry) {
          const e = (c.email || '').trim();
          if (e && !seenEmails.has(e.toLowerCase())) {
            seenEmails.add(e.toLowerCase());
            direct.push(c);
            if (direct.length >= 6) break;
          }
        }
      }
      for (const r of recentRecipients) {
        const e = (r.email || '').trim();
        if (e && !seenEmails.has(e.toLowerCase())) {
          seenEmails.add(e.toLowerCase());
          recent.push(r);
          if (recent.length >= 5) break;
        }
      }
      return { direct, fromGroups, recent };
    }

    for (const c of groupFilteredRegistry) {
      const ce = (c.email || '').trim();
      if (!ce) continue;
      if (ce.toLowerCase().includes(q) || (c.name || '').toLowerCase().includes(q)) {
        if (!seenEmails.has(ce.toLowerCase())) {
          seenEmails.add(ce.toLowerCase());
          direct.push(c);
          if (direct.length >= 6) break;
        }
      }
    }

    for (const c of registry) {
      const ce = (c.email || '').trim();
      const cg = (c.group_of || '').trim();
      if (!ce || !cg) continue;
      if (cg.toLowerCase().includes(q) && !seenEmails.has(ce.toLowerCase())) {
        seenEmails.add(ce.toLowerCase());
        fromGroups.push(c);
        if (fromGroups.length >= 6) break;
      }
    }

    for (const r of recentRecipients) {
      const re = (r.email || '').trim();
      if (!re || seenEmails.has(re.toLowerCase())) continue;
      if (re.toLowerCase().includes(q) || (r.name || '').toLowerCase().includes(q)) {
        seenEmails.add(re.toLowerCase());
        recent.push(r);
        if (recent.length >= 4) break;
      }
    }

    return { direct, fromGroups, recent };
  }, [emailQuery, groupFilter, groupFilteredRegistry, registry, recentRecipients]);

  const ccEmailSet = useMemo(
    () => new Set(parseEmailList(ccEmail).map((e) => e.toLowerCase())),
    [ccEmail]
  );

  const toGhostSuggestions = useMemo(() => {
    const toNorm = receiverEmail.trim().toLowerCase();
    return associatedSuggestions
      .filter((s) => s.email && s.email.toLowerCase() !== toNorm)
      .slice(0, 5);
  }, [associatedSuggestions, receiverEmail]);

  const ccGhostSuggestions = useMemo(() => {
    const toNorm = receiverEmail.trim().toLowerCase();
    return associatedSuggestions
      .filter((s) => {
        if (!s.email) return false;
        const lower = s.email.toLowerCase();
        return lower !== toNorm && !ccEmailSet.has(lower);
      })
      .slice(0, 6);
  }, [associatedSuggestions, receiverEmail, ccEmailSet]);

  const isFinalizedCcSegment = useMemo(() => {
    const { segment } = getActiveCcSegment(ccEmail);
    if (!segment || !COMPLETE_EMAIL_RE.test(segment)) return false;
    const segLower = segment.toLowerCase();
    const hasLongerMatch = (addr) => {
      const l = (addr || '').trim().toLowerCase();
      return l.length > segLower.length && l.startsWith(segLower);
    };
    for (const s of associatedSuggestions) {
      if (hasLongerMatch(s.email)) return false;
    }
    for (const r of recentRecipients) {
      if (hasLongerMatch(r.email)) return false;
    }
    for (const c of registry) {
      if (hasLongerMatch(c.email)) return false;
      for (const savedCc of parseEmailList(c.cc)) {
        if (hasLongerMatch(savedCc)) return false;
      }
    }
    return true;
  }, [ccEmail, associatedSuggestions, recentRecipients, registry]);

  const ccDropdownData = useMemo(() => {
    const { prefix, segment } = getActiveCcSegment(ccEmail);
    const q = isFinalizedCcSegment ? '' : segment.toLowerCase();
    const excludeSet = new Set(prefix.map((e) => e.toLowerCase()));
    if (isFinalizedCcSegment && segment) excludeSet.add(segment.toLowerCase());
    const toNorm = receiverEmail.trim().toLowerCase();
    if (toNorm) excludeSet.add(toNorm);

    const seen = new Set(excludeSet);
    const usual = [];
    const groupActions = [];
    const groupMemberEmails = [];
    const contacts = [];
    const recent = [];

    for (const s of associatedSuggestions) {
      const addr = (s.email || '').trim();
      const lower = addr.toLowerCase();
      if (!addr || seen.has(lower)) continue;
      if (
        !q ||
        lower.includes(q) ||
        (s.name || '').toLowerCase().includes(q) ||
        (s.group_of || '').toLowerCase().includes(q)
      ) {
        seen.add(lower);
        usual.push(s);
        if (usual.length >= 5) break;
      }
    }

    const canonicalActiveGroup = groupFilter.trim()
      ? groupCanonicalByLower.get(groupFilter.trim().toLowerCase())
      : null;
    const matchedGroups = q
      ? distinctGroups.filter((g) => g.toLowerCase().includes(q)).slice(0, 3)
      : canonicalActiveGroup
        ? [canonicalActiveGroup]
        : [];

    for (const g of matchedGroups) {
      const members = groupMembersByName.get(g) || [];
      const addableEmails = [];
      const groupSeen = new Set(excludeSet);
      for (const m of members) {
        const me = (m.email || '').trim();
        if (me && !groupSeen.has(me.toLowerCase())) {
          groupSeen.add(me.toLowerCase());
          addableEmails.push(me);
        }
      }
      if (addableEmails.length > 0) {
        groupActions.push({ group: g, emails: addableEmails });
      }
      let addedForGroup = 0;
      for (const m of members) {
        const me = (m.email || '').trim();
        const lower = me.toLowerCase();
        if (me && !seen.has(lower)) {
          seen.add(lower);
          groupMemberEmails.push({ email: me, name: m.name, group_of: g });
          addedForGroup += 1;
          if (addedForGroup >= 4) break;
        }
      }
    }

    if (q) {
      for (const c of registry) {
        const ce = (c.email || '').trim();
        if (ce && !seen.has(ce.toLowerCase())) {
          if (ce.toLowerCase().includes(q) || (c.name || '').toLowerCase().includes(q)) {
            seen.add(ce.toLowerCase());
            contacts.push({ email: ce, name: c.name, group_of: c.group_of || '' });
            if (contacts.length >= 6) break;
          }
        }
        if (contacts.length >= 6) break;
        for (const savedCc of parseEmailList(c.cc)) {
          const lower = savedCc.toLowerCase();
          if (!seen.has(lower) && (lower.includes(q) || (c.name || '').toLowerCase().includes(q))) {
            seen.add(lower);
            contacts.push({ email: savedCc, name: `${c.name} (CC)`, group_of: c.group_of || '' });
            if (contacts.length >= 6) break;
          }
        }
        if (contacts.length >= 6) break;
      }
    }

    for (const r of recentRecipients) {
      const re = (r.email || '').trim();
      const lower = re.toLowerCase();
      if (!re || seen.has(lower)) continue;
      if (!q || lower.includes(q) || (r.name || '').toLowerCase().includes(q)) {
        seen.add(lower);
        recent.push(r);
        if (recent.length >= 4) break;
      }
    }

    return { usual, groupActions, groupMemberEmails, contacts, recent };
  }, [
    ccEmail,
    isFinalizedCcSegment,
    receiverEmail,
    associatedSuggestions,
    distinctGroups,
    groupFilter,
    groupCanonicalByLower,
    groupMembersByName,
    registry,
    recentRecipients,
  ]);

  // --- Selection handlers ---
  const selectClient = useCallback((client) => {
    setReceiverName(client.name);
    setNameQuery(client.name);
    setReceiverEmail(client.email || '');
    setEmailQuery(client.email || '');
    setCcEmail(client.cc || '');
    setPhone(client.phone || '');
    setActiveDropdown(null);
  }, []);

  const selectRecentForTo = useCallback(
    (rec) => {
      setReceiverEmail(rec.email || '');
      setEmailQuery(rec.email || '');
      if (!receiverName.trim() && rec.name) {
        setReceiverName(rec.name);
        setNameQuery(rec.name);
      }
      setActiveDropdown(null);
    },
    [receiverName]
  );

  const applyToGhostSuggestion = (suggestion) => {
    setReceiverEmail(suggestion.email);
    setEmailQuery(suggestion.email);
    if (!receiverName.trim() && suggestion.name) {
      setReceiverName(suggestion.name);
      setNameQuery(suggestion.name);
    }
    setActiveDropdown(null);
  };

  const handleAddCcGhost = (emailToAdd) => {
    setCcEmail((prev) => appendEmailsToCc(prev, emailToAdd, receiverEmail));
    setActiveDropdown(null);
  };

  const handleAddAllCcGhosts = () => {
    const all = ccGhostSuggestions.map((s) => s.email);
    setCcEmail((prev) => appendEmailsToCc(prev, all, receiverEmail));
    setActiveDropdown(null);
  };

  const handleSelectCcDropdownItem = useCallback(
    (emailOrEmails) => {
      setCcEmail((prev) =>
        isFinalizedCcSegment
          ? appendEmailsToCc(prev, emailOrEmails, receiverEmail)
          : replaceActiveCcSegment(prev, emailOrEmails, receiverEmail)
      );
      setActiveDropdown(null);
    },
    [isFinalizedCcSegment, receiverEmail]
  );

  const handleNameChange = (val) => {
    setNameQuery(val);
    setReceiverName(val);
    setActiveDropdown(
      val.length > 0 || (groupFilter.trim().length > 0 && groupMembers.length > 0) ? 'name' : null
    );
  };

  const handleEmailChange = (val) => {
    setEmailQuery(val);
    setReceiverEmail(val);
    setActiveDropdown('email');
  };

  const handleCcChange = (val) => {
    setCcEmail(val);
    setActiveDropdown('cc');
  };

  // --- Sectioned options for SmartAutocompleteInput ---
  const nameSections = useMemo(() => {
    const hasQuery = nameQuery.trim().length > 0;
    const primaryClients = hasQuery ? filteredByName : groupMembers;
    const showClientHeader =
      hasQuery && (recentByName.length > 0 || nameMatchingGroups.length > 0);

    return [
      {
        id: 'name-clients',
        header: showClientHeader ? 'Clients' : null,
        items: primaryClients.map((c) => ({
          key: `name-client-${c.id}`,
          avatar: (c.name || '?').charAt(0).toUpperCase(),
          title: c.name,
          subtitle: c.email || 'No email',
          badge: c.group_of ? `🏢 ${c.group_of}` : null,
          onSelect: () => {
            if (
              groupFilter.trim() &&
              (c.group_of || '').trim().toLowerCase() !== groupFilter.trim().toLowerCase()
            ) {
              setGroupFilter((c.group_of || '').trim());
            }
            selectClient(c);
          },
        })),
      },
      {
        id: 'name-recent',
        header: 'Recent Recipients',
        items: hasQuery
          ? recentByName.map((r) => ({
              key: `recent-name-${r.email || r.name}`,
              avatar: '🕒',
              title: r.name || r.email,
              subtitle: r.email || 'No email',
              badge: 'Recent',
              onSelect: () => {
                setReceiverName(r.name || r.email || '');
                setNameQuery(r.name || r.email || '');
                if (r.email) {
                  setReceiverEmail(r.email);
                  setEmailQuery(r.email);
                }
                setActiveDropdown(null);
              },
            }))
          : [],
      },
      {
        id: 'name-groups',
        header: 'Matching Groups',
        items: hasQuery
          ? nameMatchingGroups.map((g) => ({
              key: `grp-${g}`,
              avatar: '🏢',
              title: g,
              subtitle: `${groupCounts.get(g) || 0} members — Filter & show members`,
              badge: 'Group',
              keepOpen: true,
              onSelect: () => {
                setGroupFilter(g);
                setNameQuery('');
                setReceiverName('');
                setActiveDropdown('name');
              },
            }))
          : [],
      },
    ];
  }, [nameQuery, filteredByName, groupMembers, recentByName, nameMatchingGroups, groupFilter, groupCounts, selectClient]);

  const emailSections = useMemo(() => {
    const showDirectHeader =
      emailDropdownData.fromGroups.length > 0 || emailDropdownData.recent.length > 0;
    return [
      {
        id: 'email-direct',
        header: showDirectHeader
          ? groupFilter.trim()
            ? `In ${groupFilter}`
            : 'Registry Contacts'
          : null,
        items: emailDropdownData.direct.map((c) => ({
          key: `email-direct-${c.id}`,
          avatar: (c.name || '?').charAt(0).toUpperCase(),
          title: c.email,
          subtitle: c.name,
          badge: c.group_of ? `🏢 ${c.group_of}` : null,
          onSelect: () => selectClient(c),
        })),
      },
      {
        id: 'email-groups',
        header: 'From Matching Groups',
        items: emailDropdownData.fromGroups.map((c) => ({
          key: `gmem-${c.id}`,
          avatar: '🏢',
          title: c.email,
          subtitle: c.name,
          badge: c.group_of,
          onSelect: () => {
            if (
              groupFilter.trim() &&
              groupFilter.trim().toLowerCase() !== (c.group_of || '').trim().toLowerCase()
            ) {
              setGroupFilter(c.group_of || '');
            }
            selectClient(c);
          },
        })),
      },
      {
        id: 'email-recent',
        header: 'Recent Recipients',
        items: emailDropdownData.recent.map((r) => ({
          key: `rec-${r.email}`,
          avatar: '🕒',
          title: r.email,
          subtitle: r.name || 'Recent dispatch',
          badge: `${r.count}x`,
          onSelect: () => selectRecentForTo(r),
        })),
      },
    ];
  }, [emailDropdownData, groupFilter, selectClient, selectRecentForTo]);

  const ccSections = useMemo(() => {
    const groupItems = [
      ...ccDropdownData.groupActions.map((ga) => ({
        key: `cc-grp-all-${ga.group}`,
        avatar: '🏢',
        title: `Add all from ${ga.group}`,
        subtitle: ga.emails.join(', '),
        badge: `${ga.emails.length} email${ga.emails.length !== 1 ? 's' : ''}`,
        onSelect: () => handleSelectCcDropdownItem(ga.emails),
      })),
      ...ccDropdownData.groupMemberEmails.map((m) => ({
        key: `cc-grp-mem-${m.email}`,
        avatar: (m.name || '?').charAt(0).toUpperCase(),
        title: m.email,
        subtitle: m.name,
        badge: `🏢 ${m.group_of}`,
        onSelect: () => handleSelectCcDropdownItem(m.email),
      })),
    ];

    return [
      {
        id: 'cc-usual',
        header: 'Usual & Associated',
        items: ccDropdownData.usual.map((s) => ({
          key: `cc-usual-${s.email}`,
          avatar: '+',
          title: s.email,
          subtitle: s.name || s.group_of || s.source_label,
          badge: `${s.source_label}${s.frequency > 0 ? ` · ${s.frequency}x` : ''}`,
          onSelect: () => handleSelectCcDropdownItem(s.email),
        })),
      },
      {
        id: 'cc-groups',
        header: 'Groups',
        items: groupItems,
      },
      {
        id: 'cc-contacts',
        header: 'Registry Contacts',
        items: ccDropdownData.contacts.map((c) => ({
          key: `cc-reg-${c.email}`,
          avatar: (c.name || '?').charAt(0).toUpperCase(),
          title: c.email,
          subtitle: c.name,
          badge: c.group_of ? `🏢 ${c.group_of}` : null,
          onSelect: () => handleSelectCcDropdownItem(c.email),
        })),
      },
      {
        id: 'cc-recent',
        header: 'Recent Recipients',
        items: ccDropdownData.recent.map((r) => ({
          key: `cc-rec-${r.email}`,
          avatar: '🕒',
          title: r.email,
          subtitle: r.name || 'Recent dispatch',
          badge: `${r.count}x`,
          onSelect: () => handleSelectCcDropdownItem(r.email),
        })),
      },
    ];
  }, [ccDropdownData, handleSelectCcDropdownItem]);

  const groupFilterSections = useMemo(
    () => [
      {
        id: 'group-filter-list',
        items: filteredGroups.map((g) => ({
          key: `gf-${g}`,
          avatar: '🏢',
          title: g,
          subtitle: `${groupCounts.get(g) || 0} members`,
          onSelect: () => {
            setGroupFilter(g);
            setActiveDropdown(null);
          },
        })),
      },
    ],
    [filteredGroups, groupCounts]
  );

  const renderAutocompleteOption = (item) => (
    <>
      <span className="ac-avatar" aria-hidden="true">{item.avatar}</span>
      <div className="ac-info">
        <span className="ac-name">{item.title}</span>
        <span className="ac-email">{item.subtitle}</span>
      </div>
      {item.badge && <span className="ac-badge">{item.badge}</span>}
    </>
  );

  // --- File handling ---
  const addFiles = async (newFiles) => {
    const pdfs = Array.from(newFiles).filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
    );
    if (pdfs.length > 0) {
      setFiles((prev) => [...prev, ...pdfs]);

      if (!receiverName && !loading) {
        const formData = new FormData();
        formData.append('file', pdfs[0]);
        try {
          const res = await fetch(`${API_BASE}/analyze-pdf`, { method: 'POST', body: formData });
          if (res.ok) {
            const data = await res.json();
            if (data.suggested_name) {
              handleNameChange(data.suggested_name);
              onStatus(`Detected client: ${data.suggested_name}`, 'info');
            }
          }
        } catch (err) {
          console.error('Auto-extraction failed', err);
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

  const removeFile = (idx) => setFiles((prev) => prev.filter((_, i) => i !== idx));

  // --- Dispatch logic ---
  const performDispatch = async () => {
    setLoading(true);
    onStatus('Processing dispatch request...', 'loading');

    const formData = new FormData();
    files.forEach((f) => formData.append('files', f));
    formData.append('sender_id', effectiveSenderId);
    formData.append('receiver_email', receiverEmail);
    formData.append('receiver_name', receiverName);
    formData.append('cc_email', ccEmail);
    formData.append('bill_type_id', effectiveBillTypeId);
    formData.append('phone', phone);
    if (isCustomized || isManualEdit) {
      formData.append('subject', manualSubject);
      formData.append('body', manualBody);
    }

    try {
      const res = await fetch(`${API_BASE}/send-bill`, { method: 'POST', body: formData });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) throw new Error(data.detail || 'Dispatch failed.');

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
    if (!effectiveSenderId || !effectiveBillTypeId) {
      onStatus('Please configure a sender profile and assigned template in Settings first.', 'error');
      return;
    }

    const normName = receiverName.trim().toLowerCase();
    const existing = registry.find((c) => (c.name || '').toLowerCase() === normName);

    if (existing) {
      const diffs = {};
      let hasDiff = false;

      if (receiverEmail.trim() && receiverEmail.trim().toLowerCase() !== (existing.email || '').toLowerCase()) {
        diffs.email = { old: existing.email, new: receiverEmail.trim() };
        hasDiff = true;
      }
      if (phone.trim() && phone.trim() !== (existing.phone || '')) {
        diffs.phone = { old: existing.phone, new: phone.trim() };
        hasDiff = true;
      }
      if (groupFilter.trim() && groupFilter.trim().toLowerCase() !== (existing.group_of || '').toLowerCase()) {
        diffs.group_of = { old: existing.group_of, new: groupFilter.trim() };
        hasDiff = true;
      }
      if (ccEmail.trim() && ccEmail.trim().toLowerCase() !== (existing.cc || '').toLowerCase()) {
        diffs.cc = { old: existing.cc, new: ccEmail.trim() };
        hasDiff = true;
      }

      if (hasDiff) {
        setExistingClientRecord(existing);
        setDiffData(diffs);
        setUpdateFields({
          email: !!diffs.email,
          phone: !!diffs.phone,
          group_of: !!diffs.group_of,
        });
        setCcAction(diffs.cc ? 'append' : 'skip');
        setShowUpdatePrompt(true);
        return;
      }
    }

    const normEmail = receiverEmail.trim().toLowerCase();
    const isKnown = registry.some(
      (c) =>
        (c.name || '').toLowerCase() === normName &&
        (c.email || '').toLowerCase() === normEmail
    );

    const shouldPrompt = settings?.prompt_save_unknown_clients !== false;

    if (!isKnown && shouldPrompt && receiverName.trim() && receiverEmail.trim()) {
      setShowSavePrompt(true);
    } else {
      performDispatch();
    }
  };

  const handleExecuteUpdateAndDispatch = async () => {
    if (!existingClientRecord) return;

    const updated = { ...existingClientRecord };
    if (diffData.email && updateFields.email) updated.email = diffData.email.new;
    if (diffData.phone && updateFields.phone) updated.phone = diffData.phone.new;
    if (diffData.group_of && updateFields.group_of) updated.group_of = diffData.group_of.new;

    if (diffData.cc) {
      if (ccAction === 'replace') {
        updated.cc = diffData.cc.new;
      } else if (ccAction === 'append') {
        const existingCCs = existingClientRecord.cc
          ? existingClientRecord.cc.split(',').map((s) => s.trim())
          : [];
        const newCCs = diffData.cc.new.split(',').map((s) => s.trim());
        updated.cc = [...new Set([...existingCCs, ...newCCs])].filter(Boolean).join(', ');
      }
    }

    try {
      const res = await fetch(`${API_BASE}/registry/${existingClientRecord.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updated),
      });
      const data = await res.json();
      if (data.status === 'success') {
        onStatus('Registry record updated successfully.', 'success');
        await refreshRegistry();
      }
    } catch {
      onStatus('Failed to update registry record.', 'error');
    }

    setShowUpdatePrompt(false);
    setDiffData(null);
    setExistingClientRecord(null);
    performDispatch();
  };

  const handleSkipUpdateAndDispatch = () => {
    setShowUpdatePrompt(false);
    setDiffData(null);
    setExistingClientRecord(null);
    performDispatch();
  };

  const handleSaveAndDispatch = async () => {
    try {
      await fetch(`${API_BASE}/registry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: receiverName.trim(),
          email: receiverEmail.trim(),
          cc: ccEmail.trim(),
          phone: phone.trim(),
          group_of: groupFilter.trim(),
        }),
      });
      await refreshRegistry();
    } catch {
      // Continue dispatch even if save fails
    }
    setShowSavePrompt(false);
    performDispatch();
  };

  const handleSkipAndDispatch = () => {
    setShowSavePrompt(false);
    performDispatch();
  };

  const handleWhatsApp = (e) => {
    e.preventDefault();
    if (!phone || !receiverName) {
      onStatus('Receiver Name and Phone are required for WhatsApp alerts.', 'error');
      return;
    }
    const safePhone = phone.replace(/[^0-9]/g, '');
    const msg = `Dear ${receiverName}, your invoice from ${templateCompany} has been sent to your email.`;
    const url = `https://wa.me/${safePhone}?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank');
  };

  const interpolate = (text) => interpolateTemplate(text, templateCompany, receiverName);

  if (!settings) {
    return <div className="text-muted animate-fade-in">Establishing secure connection...</div>;
  }

  return (
    <div className="animate-fade-in">
      <div className="page-header">
        <h1 className="page-title">
          Send Bill - <span style={{ color: 'var(--primary)' }}>{currentCompany}</span>
        </h1>
        <p className="page-subtitle">
          Configure dispatch details for <strong>{currentCompany}</strong>.
        </p>
      </div>

      <div
        className="drop-zone"
        onDragOver={(e) => {
          e.preventDefault();
          e.currentTarget.classList.add('active');
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          e.currentTarget.classList.remove('active');
        }}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
      >
        {files.length > 0 ? (
          <div className="file-list drop-zone-files">
            <button
              type="button"
              className="secondary-btn mb-2"
              style={{ padding: '0.5rem 1.5rem', borderRadius: '20px', fontSize: '0.9rem' }}
              onClick={(e) => {
                e.stopPropagation();
                fileInputRef.current?.click();
              }}
            >
              + Add More Invoices
            </button>
            <p className="text-muted" style={{ fontSize: '0.85rem', marginBottom: '1rem', textAlign: 'center' }}>
              {files.length} file(s) queued for dispatch
            </p>
            <div style={{ width: '100%', maxWidth: '500px', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {files.map((f, i) => (
                <div key={`${f.name}-${i}`} className="file-item" onClick={(e) => e.stopPropagation()}>
                  <span className="file-info">📄 {f.name}</span>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Remove ${f.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      removeFile(i);
                    }}
                  >
                    ❌
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div>
            <div className="drop-icon" aria-hidden="true">📤</div>
            <p className="text-muted">Drag &amp; Drop PDF Invoices here, or click to browse</p>
          </div>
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

      <form onSubmit={handleSubmit}>
        <div className="sticky-actions">
          <button
            type="button"
            className="secondary-btn"
            onClick={handleWhatsApp}
            disabled={!phone}
            title={!phone ? 'Receiver Phone Number required for WhatsApp Alert' : 'Open WhatsApp message draft'}
          >
            💬 WhatsApp Alert
          </button>
          <button type="submit" className="primary-btn pulse" disabled={loading} style={{ width: 'auto' }}>
            {loading ? 'Initializing...' : '✉️ Dispatch Invoice'}
          </button>
        </div>

        <div className="grid-2">
          <div>
            <div className="form-group">
              <label htmlFor="dispatch-sender" style={{ display: 'block', marginBottom: '0.25rem' }}>
                Service Account Profile
              </label>
              <select
                id="dispatch-sender"
                value={effectiveSenderId}
                onChange={(e) => setSenderId(e.target.value)}
                required
              >
                {sendersList.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.company_name ? `${s.company_name} (${s.email})` : s.email}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label htmlFor="dispatch-receiver-name">Receiver Name</label>
              <SmartAutocompleteInput
                id="dispatch-receiver-name"
                containerRef={nameDropRef}
                value={nameQuery}
                onChange={handleNameChange}
                isOpen={activeDropdown === 'name'}
                onOpenChange={(open) => setActiveDropdown(open ? 'name' : null)}
                onFocus={() => {
                  if (nameQuery.length > 0 || (groupFilter.trim() && groupMembers.length > 0)) {
                    setActiveDropdown('name');
                  } else {
                    setActiveDropdown(null);
                  }
                }}
                sections={nameSections}
                renderItem={renderAutocompleteOption}
                required
                placeholder={groupFilter ? `Search in ${groupFilter}...` : 'Start typing name or group...'}
                autoComplete="off"
              />
            </div>

            <div className="form-group">
              <label htmlFor="dispatch-receiver-email">Receiver Email</label>
              <SmartAutocompleteInput
                id="dispatch-receiver-email"
                type="email"
                containerRef={emailDropRef}
                value={emailQuery}
                onChange={handleEmailChange}
                isOpen={activeDropdown === 'email'}
                onOpenChange={(open) => setActiveDropdown(open ? 'email' : null)}
                onFocus={() => setActiveDropdown('email')}
                sections={emailSections}
                renderItem={renderAutocompleteOption}
                required
                placeholder="Start typing email, name, or group..."
                autoComplete="off"
              />
              <ToGhostSuggestionsRow
                suggestions={toGhostSuggestions}
                ccEmailSet={ccEmailSet}
                onSelectTo={applyToGhostSuggestion}
                onAddCc={handleAddCcGhost}
              />
            </div>

            <div className="form-group">
              <label htmlFor="dispatch-cc-email">CC Email (Carbon Copy)</label>
              <SmartAutocompleteInput
                id="dispatch-cc-email"
                containerRef={ccDropRef}
                value={ccEmail}
                onChange={handleCcChange}
                isOpen={activeDropdown === 'cc'}
                onOpenChange={(open) => setActiveDropdown(open ? 'cc' : null)}
                onFocus={() => setActiveDropdown('cc')}
                sections={ccSections}
                renderItem={renderAutocompleteOption}
                placeholder="Ex. manager@example.com, accounts@example.com or group name..."
                autoComplete="off"
              />
              <CcGhostSuggestionsRow
                suggestions={ccGhostSuggestions}
                onAddCc={handleAddCcGhost}
                onAddAllCc={handleAddAllCcGhosts}
              />
            </div>
          </div>

          <div>
            <div className="form-group">
              <label htmlFor="dispatch-group-filter">Group Filter</label>
              <SmartAutocompleteInput
                id="dispatch-group-filter"
                containerRef={groupDropRef}
                value={groupFilter}
                onChange={(val) => {
                  setGroupFilter(val);
                  setActiveDropdown('group');
                }}
                isOpen={activeDropdown === 'group'}
                onOpenChange={(open) => setActiveDropdown(open ? 'group' : null)}
                onFocus={() => {
                  if (distinctGroups.length > 0) setActiveDropdown('group');
                }}
                sections={groupFilterSections}
                renderItem={renderAutocompleteOption}
                showClear
                onClear={() => setGroupFilter('')}
                clearLabel="Clear group filter"
                placeholder="Filter by group (optional)..."
                autoComplete="off"
              />
            </div>

            <div className="form-group">
              <label htmlFor="dispatch-template">Service Package (Email Template)</label>
              <select
                id="dispatch-template"
                value={effectiveBillTypeId}
                onChange={(e) => setBillTypeId(e.target.value)}
                required
              >
                {availableTemplates.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
                {availableTemplates.length === 0 && <option value="">No packages assigned</option>}
              </select>
            </div>

            <div className="form-group">
              <label htmlFor="dispatch-phone">WhatsApp Contact Number</label>
              <input
                id="dispatch-phone"
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Ex. +91 9876543210"
              />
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
                    onClick={() => {
                      if (!isCustomized) {
                        setManualSubject(interpolate(currentBillType.subject));
                        setManualBody(interpolate(currentBillType.body));
                      }
                      setIsManualEdit(true);
                    }}
                  >
                    📝 Customize Email
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="secondary-btn preview-action-btn preview-action-apply"
                      onClick={() => {
                        setIsCustomized(true);
                        setIsManualEdit(false);
                        onStatus('✔ Custom edits applied.', 'success');
                      }}
                    >
                      ✔ Apply
                    </button>
                    <button
                      type="button"
                      className="secondary-btn preview-action-btn preview-action-cancel"
                      onClick={() => {
                        setIsManualEdit(false);
                        if (!isCustomized) {
                          setManualSubject(interpolate(currentBillType.subject));
                          setManualBody(interpolate(currentBillType.body));
                        }
                      }}
                    >
                      ✕ Cancel
                    </button>
                    <button
                      type="button"
                      className="secondary-btn preview-action-btn preview-action-revert"
                      onClick={() => {
                        setIsCustomized(false);
                        setIsManualEdit(false);
                        setManualSubject(interpolate(currentBillType.subject));
                        setManualBody(interpolate(currentBillType.body));
                        onStatus('🔄 Content reverted to original template.', 'info');
                      }}
                    >
                      🔄 Revert
                    </button>
                  </>
                )}
              </div>
            </div>
            <div className="preview-meta">
              <div className="preview-meta-row">
                <span className="preview-label">From:</span>
                <span className="preview-value">
                  {currentCompany} &lt;{currentSender?.email}&gt;
                </span>
              </div>
              <div className="preview-meta-row" style={{ alignItems: 'center' }}>
                <span className="preview-label">Subject:</span>
                {isManualEdit ? (
                  <input
                    type="text"
                    className="preview-value preview-edit-input"
                    value={manualSubject}
                    onChange={(e) => setManualSubject(e.target.value)}
                  />
                ) : (
                  <span className="preview-value">
                    {isCustomized ? manualSubject : interpolate(currentBillType.subject)}
                  </span>
                )}
              </div>
            </div>
            <div className="preview-content">
              {isManualEdit ? (
                <textarea
                  className="preview-edit-textarea"
                  value={manualBody}
                  onChange={(e) => setManualBody(e.target.value)}
                />
              ) : isCustomized ? (
                manualBody
              ) : (
                interpolate(currentBillType.body)
              )}
            </div>
          </div>
        )}
      </form>

      <NewClientPromptModal
        isOpen={showSavePrompt}
        receiverName={receiverName}
        receiverEmail={receiverEmail}
        onSkipAndSend={handleSkipAndDispatch}
        onSaveAndSend={handleSaveAndDispatch}
      />

      <UpdateClientPromptModal
        isOpen={showUpdatePrompt}
        diffData={diffData}
        receiverName={receiverName}
        updateFields={updateFields}
        onToggleField={(field, checked) =>
          setUpdateFields((prev) => ({ ...prev, [field]: checked }))
        }
        ccAction={ccAction}
        onChangeCcAction={setCcAction}
        onSkipAndSend={handleSkipUpdateAndDispatch}
        onUpdateAndSend={handleExecuteUpdateAndDispatch}
      />
    </div>
  );
}
