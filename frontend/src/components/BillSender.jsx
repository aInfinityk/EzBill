// Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
import { useState, useEffect, useRef, useMemo } from 'react';

const API_BASE = '/api';

const COMPLETE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const parseEmailList = (raw) =>
  (raw || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);

const getActiveCcSegment = (raw) => {
  const parts = (raw || '').split(',');
  const segment = (parts[parts.length - 1] || '').trim();
  const prefix = parts
    .slice(0, -1)
    .map(s => s.trim())
    .filter(Boolean);
  return { prefix, segment };
};

const replaceActiveCcSegment = (raw, emailsToAdd, excludeEmail = '') => {
  const { prefix } = getActiveCcSegment(raw);
  const additions = Array.isArray(emailsToAdd) ? emailsToAdd : [emailsToAdd];
  const seen = new Set(prefix.map(e => e.toLowerCase()));
  const excludeNorm = (excludeEmail || '').trim().toLowerCase();
  const merged = [...prefix];
  for (const addr of additions) {
    const clean = (addr || '').trim();
    const lower = clean.toLowerCase();
    if (clean && lower !== excludeNorm && !seen.has(lower)) {
      seen.add(lower);
      merged.push(clean);
    }
  }
  return merged.join(', ');
};

const appendEmailsToCc = (raw, emailsToAdd, excludeEmail = '') => {
  const existing = parseEmailList(raw);
  const additions = Array.isArray(emailsToAdd) ? emailsToAdd : [emailsToAdd];
  const seen = new Set(existing.map(e => e.toLowerCase()));
  const excludeNorm = (excludeEmail || '').trim().toLowerCase();
  const merged = [...existing];
  for (const addr of additions) {
    const clean = (addr || '').trim();
    const lower = clean.toLowerCase();
    if (clean && lower !== excludeNorm && !seen.has(lower)) {
      seen.add(lower);
      merged.push(clean);
    }
  }
  return merged.join(', ');
};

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
  const fileInputRef = useRef(null);

  // Registry + Autocomplete state (single coordinated activeDropdown prevents clashes)
  const [registry, setRegistry] = useState([]);
  const [nameQuery, setNameQuery] = useState('');
  const [emailQuery, setEmailQuery] = useState('');
  const [activeDropdown, setActiveDropdown] = useState(null); // null | 'group' | 'name' | 'email' | 'cc'
  const [associatedSuggestions, setAssociatedSuggestions] = useState([]);
  const [recentRecipients, setRecentRecipients] = useState([]);
  const nameDropRef = useRef(null);
  const emailDropRef = useRef(null);
  const ccDropRef = useRef(null);
  const groupDropRef = useRef(null);

  // Group filter state
  const [groupFilter, setGroupFilter] = useState('');

  // Auto-save dialog state
  const [showSavePrompt, setShowSavePrompt] = useState(false);

  // Fetch registry on mount and when tab becomes active
  useEffect(() => {
    if (isActive === false) return;
    const controller = new AbortController();
    fetch(`${API_BASE}/registry`, { signal: controller.signal })
      .then(res => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then(data => setRegistry(Array.isArray(data) ? data : []))
      .catch(err => {
        if (err.name !== 'AbortError') console.error('Failed to load registry:', err);
      });
    return () => controller.abort();
  }, [isActive]);

  // Debounced fetch of associated co-recipients & recent history recipients
  useEffect(() => {
    if (isActive === false) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const params = new URLSearchParams();
      if (receiverEmail.trim()) params.set('email', receiverEmail.trim());
      if (receiverName.trim()) params.set('name', receiverName.trim());
      if (groupFilter.trim()) params.set('group', groupFilter.trim());
      fetch(`${API_BASE}/recipient-suggestions?${params.toString()}`, { signal: controller.signal })
        .then(res => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
        .then(data => {
          setAssociatedSuggestions(Array.isArray(data?.associated) ? data.associated : []);
          setRecentRecipients(Array.isArray(data?.recent_recipients) ? data.recent_recipients : []);
        })
        .catch(err => {
          if (err.name !== 'AbortError') console.error('Failed to load recipient suggestions:', err);
        });
    }, 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [isActive, receiverEmail, receiverName, groupFilter]);

  // Close active dropdown on outside click or Escape key
  useEffect(() => {
    const handleMouseDown = (e) => {
      const insideAny = [nameDropRef, emailDropRef, ccDropRef, groupDropRef].some(
        ref => ref.current && ref.current.contains(e.target)
      );
      if (!insideAny) setActiveDropdown(null);
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setActiveDropdown(null);
    };
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // Initialize form when settings load or change (and recover if selected sender was removed)
  useEffect(() => {
    if (!settings) return;
    const senders = settings.senders || [];
    const hasValidSender = senderId && senders.some(s => s.id === senderId);
    if (!hasValidSender) {
      if (senders.length > 0) {
        const firstSender = senders[0];
        setSenderId(firstSender.id);
        setBillTypeId(firstSender.assigned_template_ids?.[0] || '');
      } else if (senderId) {
        setSenderId('');
        setBillTypeId('');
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

  // --- Autocomplete helpers (memoized for snappy typing on large registries) ---
  const { distinctGroups, groupCounts, groupMembersByName, groupCanonicalByLower } = useMemo(() => {
    const counts = new Map();
    const byGroup = new Map();
    const canonical = new Map();
    for (const c of registry) {
      const g = (c.group_of || '').trim();
      if (g) {
        const key = g.toLowerCase();
        const label = canonical.get(key) || g;
        if (!canonical.has(key)) canonical.set(key, label);
        counts.set(label, (counts.get(label) || 0) + 1);
        if (!byGroup.has(label)) byGroup.set(label, []);
        byGroup.get(label).push(c);
      }
    }
    return {
      distinctGroups: Array.from(counts.keys()),
      groupCounts: counts,
      groupMembersByName: byGroup,
      groupCanonicalByLower: canonical,
    };
  }, [registry]);

  const filteredGroups = useMemo(() => {
    const q = groupFilter.trim().toLowerCase();
    if (!q) return distinctGroups.slice(0, 10);
    return distinctGroups.filter(g => g.toLowerCase().includes(q)).slice(0, 10);
  }, [distinctGroups, groupFilter]);

  const groupFilteredRegistry = useMemo(() => {
    if (!groupFilter.trim()) return registry;
    const gf = groupFilter.trim().toLowerCase();
    return registry.filter(c => (c.group_of || '').trim().toLowerCase() === gf);
  }, [registry, groupFilter]);

  const groupMembers = useMemo(
    () => (groupFilter.trim() ? groupFilteredRegistry.slice(0, 8) : []),
    [groupFilter, groupFilteredRegistry]
  );

  // Receiver Name dropdown: matching clients FIRST (prefix-ranked, with fallback beyond groupFilter + recent history), then matching groups
  const nameMatchingGroups = useMemo(() => {
    const q = nameQuery.trim().toLowerCase();
    if (!q) return [];
    const activeGf = groupFilter.trim().toLowerCase();
    return distinctGroups
      .filter(g => g.toLowerCase().includes(q) && g.toLowerCase() !== activeGf)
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
    const clients = scored.slice(0, 8).map(item => item.client);

    const seenKeys = new Set(
      clients.map(c => (c.email || c.name || '').trim().toLowerCase()).filter(Boolean)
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

  // Receiver Email (To) dropdown: direct registry matches + matching group members + recent history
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

    // 1. Direct registry matches (email or name)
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

    // 2. Members of groups whose group_of matches q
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

    // 3. Recent dispatch history recipients matching q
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

  // Ghost suggestion pills (deduplicated against To / CC)
  const ccEmailSet = useMemo(
    () => new Set(parseEmailList(ccEmail).map(e => e.toLowerCase())),
    [ccEmail]
  );

  const toGhostSuggestions = useMemo(() => {
    const toNorm = receiverEmail.trim().toLowerCase();
    return associatedSuggestions
      .filter(s => s.email && s.email.toLowerCase() !== toNorm)
      .slice(0, 5);
  }, [associatedSuggestions, receiverEmail]);

  const ccGhostSuggestions = useMemo(() => {
    const toNorm = receiverEmail.trim().toLowerCase();
    return associatedSuggestions
      .filter(s => {
        if (!s.email) return false;
        const lower = s.email.toLowerCase();
        return lower !== toNorm && !ccEmailSet.has(lower);
      })
      .slice(0, 6);
  }, [associatedSuggestions, receiverEmail, ccEmailSet]);

  // Detect when the trailing CC segment is already a complete finalized email
  // (e.g. pre-filled by selectClient or previously selected) so focusing CC shows
  // remaining suggestions and clicking appends rather than overwriting it.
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

  // Comma-aware CC autocomplete dropdown
  const ccDropdownData = useMemo(() => {
    const { prefix, segment } = getActiveCcSegment(ccEmail);
    const q = isFinalizedCcSegment ? '' : segment.toLowerCase();
    const excludeSet = new Set(prefix.map(e => e.toLowerCase()));
    if (isFinalizedCcSegment && segment) excludeSet.add(segment.toLowerCase());
    const toNorm = receiverEmail.trim().toLowerCase();
    if (toNorm) excludeSet.add(toNorm);

    const seen = new Set(excludeSet);
    const usual = [];
    const groupActions = [];
    const groupMemberEmails = [];
    const contacts = [];
    const recent = [];

    // 1. Usual / associated co-recipients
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

    // 2. Matching groups ("Add all from <Group>" + individual member emails)
    const canonicalActiveGroup = groupFilter.trim()
      ? groupCanonicalByLower.get(groupFilter.trim().toLowerCase())
      : null;
    const matchedGroups = q
      ? distinctGroups.filter(g => g.toLowerCase().includes(q)).slice(0, 3)
      : (canonicalActiveGroup ? [canonicalActiveGroup] : []);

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

    // 3. Registry primary emails & saved CCs
    if (q) {
      for (const c of registry) {
        const ce = (c.email || '').trim();
        if (ce && !seen.has(ce.toLowerCase())) {
          if (
            ce.toLowerCase().includes(q) ||
            (c.name || '').toLowerCase().includes(q)
          ) {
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

    // 4. Recent history recipients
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
  }, [ccEmail, isFinalizedCcSegment, receiverEmail, associatedSuggestions, distinctGroups, groupFilter, groupCanonicalByLower, groupMembersByName, registry, recentRecipients]);

  const selectClient = (client) => {
    setReceiverName(client.name);
    setNameQuery(client.name);
    setReceiverEmail(client.email || '');
    setEmailQuery(client.email || '');
    setCcEmail(client.cc || '');
    setPhone(client.phone || '');
    setActiveDropdown(null);
  };

  const selectRecentForTo = (rec) => {
    setReceiverEmail(rec.email || '');
    setEmailQuery(rec.email || '');
    if (!receiverName.trim() && rec.name) {
      setReceiverName(rec.name);
      setNameQuery(rec.name);
    }
    setActiveDropdown(null);
  };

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
    setCcEmail(prev => appendEmailsToCc(prev, emailToAdd, receiverEmail));
    setActiveDropdown(null);
  };

  const handleAddAllCcGhosts = () => {
    const all = ccGhostSuggestions.map(s => s.email);
    setCcEmail(prev => appendEmailsToCc(prev, all, receiverEmail));
    setActiveDropdown(null);
  };

  const handleSelectCcDropdownItem = (emailOrEmails) => {
    setCcEmail(prev =>
      isFinalizedCcSegment
        ? appendEmailsToCc(prev, emailOrEmails, receiverEmail)
        : replaceActiveCcSegment(prev, emailOrEmails, receiverEmail)
    );
    setActiveDropdown(null);
  };

  const handleNameChange = (val) => {
    setNameQuery(val);
    setReceiverName(val);
    setActiveDropdown(val.length > 0 || (groupFilter.trim().length > 0 && groupMembers.length > 0) ? 'name' : null);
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

  // --- File handling ---
  const addFiles = async (newFiles) => {
    const pdfs = Array.from(newFiles).filter(
      f => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
    );
    if (pdfs.length > 0) {
      setFiles(prev => [...prev, ...pdfs]);
      
      // Auto-extract name if field is empty
      if (!receiverName && !loading) {
        const formData = new FormData();
        formData.append('file', pdfs[0]);
        try {
          const res = await fetch('/api/analyze-pdf', { method: 'POST', body: formData });
          if (res.ok) {
            const data = await res.json();
            if (data.suggested_name) {
              handleNameChange(data.suggested_name);
              onStatus(`Detected client: ${data.suggested_name}`, 'info');
            }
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
    if (isCustomized || isManualEdit) {
      formData.append('subject', manualSubject);
      formData.append('body', manualBody);
    }

    try {
      const res = await fetch('/api/send-bill', { method: 'POST', body: formData });
      const data = await res.json().catch(() => ({}));
      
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
    if (!senderId || !billTypeId) {
      onStatus('Please configure a sender profile and assigned template in Settings first.', 'error');
      return;
    }

    const normName = receiverName.trim().toLowerCase();
    const existing = registry.find(c => (c.name || '').toLowerCase() === normName);

    if (existing) {
      // Check for differences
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
          group_of: !!diffs.group_of
        });
        setCcAction(diffs.cc ? 'append' : 'skip');
        setShowUpdatePrompt(true);
        return;
      }
    }

    // Check if client exists in registry
    const normEmail = receiverEmail.trim().toLowerCase();
    const isKnown = registry.some(c =>
      (c.name || '').toLowerCase() === normName &&
      (c.email || '').toLowerCase() === normEmail
    );

    const shouldPrompt = settings?.prompt_save_unknown_clients !== false;

    if (!isKnown && shouldPrompt && receiverName.trim() && receiverEmail.trim()) {
      // Show custom confirmation dialog
      setShowSavePrompt(true);
    } else {
      performDispatch();
    }
  };

  const handleExecuteUpdateAndDispatch = async () => {
    if (!existingClientRecord) return;
    
    // Prepare updated record payload
    const updated = { ...existingClientRecord };
    
    if (diffData.email && updateFields.email) {
      updated.email = diffData.email.new;
    }
    if (diffData.phone && updateFields.phone) {
      updated.phone = diffData.phone.new;
    }
    if (diffData.group_of && updateFields.group_of) {
      updated.group_of = diffData.group_of.new;
    }
    
    if (diffData.cc) {
      if (ccAction === 'replace') {
        updated.cc = diffData.cc.new;
      } else if (ccAction === 'append') {
        const existingCCs = existingClientRecord.cc ? existingClientRecord.cc.split(',').map(s => s.trim()) : [];
        const newCCs = diffData.cc.new.split(',').map(s => s.trim());
        const mergedCCs = [...new Set([...existingCCs, ...newCCs])].filter(Boolean).join(', ');
        updated.cc = mergedCCs;
      }
    }

    try {
      const res = await fetch(`${API_BASE}/registry/${existingClientRecord.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updated)
      });
      const data = await res.json();
      if (data.status === 'success') {
        onStatus('Registry record updated successfully.', 'success');
        // Refresh local registry
        const rRes = await fetch(`${API_BASE}/registry`);
        const rData = await rRes.json();
        setRegistry(Array.isArray(rData) ? rData : []);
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
    // Save to registry, then dispatch
    try {
      await fetch(`${API_BASE}/registry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          name: receiverName.trim(), 
          email: receiverEmail.trim(), 
          cc: ccEmail.trim(), 
          phone: phone.trim(),
          group_of: groupFilter.trim()
        })
      });
      // Refresh local registry
      const res = await fetch(`${API_BASE}/registry`);
      const data = await res.json();
      setRegistry(Array.isArray(data) ? data : []);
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

  if (!settings) return <div className="text-muted animate-fade-in">Establishing secure connection...</div>;

  const currentSender = settings?.senders?.find(s => s.id === senderId);
  const currentCompany = currentSender?.company_name || "EzBill";
  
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
        onClick={() => fileInputRef.current.click()}
      >
        {files.length > 0 ? (
          <div className="file-list" style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <button 
              type="button" 
              className="secondary-btn mb-2" 
              style={{ padding: '0.5rem 1.5rem', borderRadius: '20px', fontSize: '0.9rem' }}
              onClick={(e) => { e.stopPropagation(); fileInputRef.current.click(); }}
            >
              + Add More Invoices
            </button>
            <p className="text-muted" style={{ fontSize: '0.85rem', marginBottom: '1rem', textAlign: 'center' }}>
              {files.length} file(s) queued for dispatch
            </p>
            <div style={{ width: '100%', maxWidth: '500px', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {files.map((f, i) => (
                <div key={i} className="file-item" onClick={(e) => e.stopPropagation()}>
                  <span className="file-info">📄 {f.name}</span>
                  <button type="button" className="icon-btn" onClick={(e) => { e.stopPropagation(); removeFile(i); }}>❌</button>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div>
            <div className="drop-icon">📤</div>
            <p className="text-muted">Drag & Drop PDF Invoices here, or click to browse</p>
          </div>
        )}
      </div>
      <input type="file" accept="application/pdf" multiple ref={fileInputRef} style={{ display: 'none' }} onChange={handleFileChange} />

      <form onSubmit={handleSubmit}>
        <div className="sticky-actions">
          <button 
            type="button" 
            className="secondary-btn" 
            onClick={handleWhatsApp}
            disabled={!phone}
            title={!phone ? "Receiver Phone Number required for WhatsApp Alert" : "Open WhatsApp message draft"}
            style={{ opacity: !phone ? 0.5 : 1, cursor: !phone ? 'not-allowed' : 'pointer' }}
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
              <label style={{ display: 'block', marginBottom: '0.25rem' }}>Service Account Profile</label>
              <select value={senderId} onChange={e => setSenderId(e.target.value)} required>
                {settings.senders.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.company_name ? `${s.company_name} (${s.email})` : s.email}
                  </option>
                ))}
              </select>
            </div>

            {/* Receiver Name — Autocomplete (supports client & group name search) */}
            <div className="form-group" ref={nameDropRef}>
              <label>Receiver Name</label>
              <div className="autocomplete-wrapper">
                <input
                  type="text"
                  value={nameQuery}
                  onChange={e => handleNameChange(e.target.value)}
                  onFocus={() => {
                    if (nameQuery.length > 0 || (groupFilter.trim() && groupMembers.length > 0)) {
                      setActiveDropdown('name');
                    } else {
                      setActiveDropdown(null);
                    }
                  }}
                  required
                  placeholder={groupFilter ? `Search in ${groupFilter}...` : "Start typing name or group..."}
                  autoComplete="off"
                />
                {activeDropdown === 'name' && (
                  (nameQuery.trim().length > 0 && (filteredByName.length > 0 || recentByName.length > 0 || nameMatchingGroups.length > 0)) ||
                  (nameQuery.trim().length === 0 && groupFilter.trim().length > 0 && groupMembers.length > 0)
                ) && (
                  <div className="autocomplete-dropdown">
                    {((nameQuery.trim().length > 0 ? filteredByName : groupMembers).length > 0) && (
                      <>
                        {nameQuery.trim().length > 0 && (recentByName.length > 0 || nameMatchingGroups.length > 0) && (
                          <div className="ac-section-header">Clients</div>
                        )}
                        {(nameQuery.trim().length > 0 ? filteredByName : groupMembers).map(c => (
                          <div
                            key={c.id}
                            className="autocomplete-item"
                            onClick={() => {
                              if (groupFilter.trim() && (c.group_of || '').trim().toLowerCase() !== groupFilter.trim().toLowerCase()) {
                                setGroupFilter((c.group_of || '').trim());
                              }
                              selectClient(c);
                            }}
                          >
                            <span className="ac-avatar">{(c.name || '?').charAt(0).toUpperCase()}</span>
                            <div className="ac-info">
                              <span className="ac-name">{c.name}</span>
                              <span className="ac-email">{c.email || 'No email'}</span>
                            </div>
                            {c.group_of && <span className="ac-badge">🏢 {c.group_of}</span>}
                          </div>
                        ))}
                      </>
                    )}
                    {nameQuery.trim().length > 0 && recentByName.length > 0 && (
                      <>
                        <div className="ac-section-header">Recent Recipients</div>
                        {recentByName.map(r => (
                          <div
                            key={`recent-name-${r.email || r.name}`}
                            className="autocomplete-item"
                            onClick={() => {
                              setReceiverName(r.name || r.email || '');
                              setNameQuery(r.name || r.email || '');
                              if (r.email) {
                                setReceiverEmail(r.email);
                                setEmailQuery(r.email);
                              }
                              setActiveDropdown(null);
                            }}
                          >
                            <span className="ac-avatar">🕒</span>
                            <div className="ac-info">
                              <span className="ac-name">{r.name || r.email}</span>
                              <span className="ac-email">{r.email || 'No email'}</span>
                            </div>
                            <span className="ac-badge">Recent</span>
                          </div>
                        ))}
                      </>
                    )}
                    {nameQuery.trim().length > 0 && nameMatchingGroups.length > 0 && (
                      <>
                        <div className="ac-section-header">Matching Groups</div>
                        {nameMatchingGroups.map(g => (
                          <div
                            key={`grp-${g}`}
                            className="autocomplete-item"
                            onClick={() => {
                              setGroupFilter(g);
                              setNameQuery('');
                              setReceiverName('');
                              setActiveDropdown('name');
                            }}
                          >
                            <span className="ac-avatar">🏢</span>
                            <div className="ac-info">
                              <span className="ac-name">{g}</span>
                              <span className="ac-email">{groupCounts.get(g) || 0} members — Filter &amp; show members</span>
                            </div>
                            <span className="ac-badge">Group</span>
                          </div>
                        ))}
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Receiver Email — Autocomplete + Grayed-out Associated Suggestions */}
            <div className="form-group" ref={emailDropRef}>
              <label>Receiver Email</label>
              <div className="autocomplete-wrapper">
                <input
                  type="email"
                  value={emailQuery}
                  onChange={e => handleEmailChange(e.target.value)}
                  onFocus={() => setActiveDropdown('email')}
                  required
                  placeholder="Start typing email, name, or group..."
                  autoComplete="off"
                />
                {activeDropdown === 'email' && (
                  emailDropdownData.direct.length > 0 ||
                  emailDropdownData.fromGroups.length > 0 ||
                  emailDropdownData.recent.length > 0
                ) && (
                  <div className="autocomplete-dropdown">
                    {emailDropdownData.direct.length > 0 && (
                      <>
                        {(emailDropdownData.fromGroups.length > 0 || emailDropdownData.recent.length > 0) && (
                          <div className="ac-section-header">{groupFilter.trim() ? `In ${groupFilter}` : 'Registry Contacts'}</div>
                        )}
                        {emailDropdownData.direct.map(c => (
                          <div key={c.id} className="autocomplete-item" onClick={() => selectClient(c)}>
                            <span className="ac-avatar">{(c.name || '?').charAt(0).toUpperCase()}</span>
                            <div className="ac-info">
                              <span className="ac-name">{c.email}</span>
                              <span className="ac-email">{c.name}</span>
                            </div>
                            {c.group_of && <span className="ac-badge">🏢 {c.group_of}</span>}
                          </div>
                        ))}
                      </>
                    )}
                    {emailDropdownData.fromGroups.length > 0 && (
                      <>
                        <div className="ac-section-header">From Matching Groups</div>
                        {emailDropdownData.fromGroups.map(c => (
                          <div
                            key={`gmem-${c.id}`}
                            className="autocomplete-item"
                            onClick={() => {
                              if (groupFilter.trim() && groupFilter.trim().toLowerCase() !== (c.group_of || '').trim().toLowerCase()) {
                                setGroupFilter(c.group_of || '');
                              }
                              selectClient(c);
                            }}
                          >
                            <span className="ac-avatar">🏢</span>
                            <div className="ac-info">
                              <span className="ac-name">{c.email}</span>
                              <span className="ac-email">{c.name}</span>
                            </div>
                            <span className="ac-badge">{c.group_of}</span>
                          </div>
                        ))}
                      </>
                    )}
                    {emailDropdownData.recent.length > 0 && (
                      <>
                        <div className="ac-section-header">Recent Recipients</div>
                        {emailDropdownData.recent.map(r => (
                          <div key={`rec-${r.email}`} className="autocomplete-item" onClick={() => selectRecentForTo(r)}>
                            <span className="ac-avatar">🕒</span>
                            <div className="ac-info">
                              <span className="ac-name">{r.email}</span>
                              <span className="ac-email">{r.name || 'Recent dispatch'}</span>
                            </div>
                            <span className="ac-badge">{r.count}x</span>
                          </div>
                        ))}
                      </>
                    )}
                  </div>
                )}
              </div>
              {toGhostSuggestions.length > 0 && (
                <div className="ghost-suggestions-row" aria-label="Related email suggestions">
                  <span className="ghost-suggestions-label">Related:</span>
                  {toGhostSuggestions.map(s => {
                    const alreadyInCc = ccEmailSet.has(s.email.toLowerCase());
                    const tooltip = `${s.name ? `${s.name} · ` : ''}${s.source_label}${s.frequency > 0 ? ` (${s.frequency}x)` : ''}`;
                    return (
                      <div key={`to-ghost-${s.email}`} className="ghost-pill-group" title={tooltip}>
                        <button
                          type="button"
                          className="ghost-pill-main"
                          onClick={() => applyToGhostSuggestion(s)}
                        >
                          <span>{s.email}</span>
                          <span className="ghost-pill-tag">{s.source_label}</span>
                        </button>
                        {!alreadyInCc && (
                          <button
                            type="button"
                            className="ghost-pill-cc"
                            title={`Add ${s.email} to CC`}
                            onClick={() => handleAddCcGhost(s.email)}
                          >
                            +CC
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* CC Email — Comma-Aware Autocomplete + Grayed-out Co-Recipient Suggestions */}
            <div className="form-group" ref={ccDropRef}>
              <label>CC Email (Carbon Copy)</label>
              <div className="autocomplete-wrapper">
                <input
                  type="text"
                  value={ccEmail}
                  onChange={e => handleCcChange(e.target.value)}
                  onFocus={() => setActiveDropdown('cc')}
                  placeholder="Ex. manager@example.com, accounts@example.com or group name..."
                  autoComplete="off"
                />
                {activeDropdown === 'cc' && (
                  ccDropdownData.usual.length > 0 ||
                  ccDropdownData.groupActions.length > 0 ||
                  ccDropdownData.groupMemberEmails.length > 0 ||
                  ccDropdownData.contacts.length > 0 ||
                  ccDropdownData.recent.length > 0
                ) && (
                  <div className="autocomplete-dropdown">
                    {ccDropdownData.usual.length > 0 && (
                      <>
                        <div className="ac-section-header">Usual &amp; Associated</div>
                        {ccDropdownData.usual.map(s => (
                          <div
                            key={`cc-usual-${s.email}`}
                            className="autocomplete-item"
                            onClick={() => handleSelectCcDropdownItem(s.email)}
                          >
                            <span className="ac-avatar">+</span>
                            <div className="ac-info">
                              <span className="ac-name">{s.email}</span>
                              <span className="ac-email">{s.name || s.group_of || s.source_label}</span>
                            </div>
                            <span className="ac-badge">
                              {s.source_label}{s.frequency > 0 ? ` · ${s.frequency}x` : ''}
                            </span>
                          </div>
                        ))}
                      </>
                    )}
                    {(ccDropdownData.groupActions.length > 0 || ccDropdownData.groupMemberEmails.length > 0) && (
                      <>
                        <div className="ac-section-header">Groups</div>
                        {ccDropdownData.groupActions.map(ga => (
                          <div
                            key={`cc-grp-all-${ga.group}`}
                            className="autocomplete-item"
                            onClick={() => handleSelectCcDropdownItem(ga.emails)}
                          >
                            <span className="ac-avatar">🏢</span>
                            <div className="ac-info">
                              <span className="ac-name">Add all from {ga.group}</span>
                              <span className="ac-email">{ga.emails.join(', ')}</span>
                            </div>
                            <span className="ac-badge">{ga.emails.length} email{ga.emails.length !== 1 ? 's' : ''}</span>
                          </div>
                        ))}
                        {ccDropdownData.groupMemberEmails.map(m => (
                          <div
                            key={`cc-grp-mem-${m.email}`}
                            className="autocomplete-item"
                            onClick={() => handleSelectCcDropdownItem(m.email)}
                          >
                            <span className="ac-avatar">{(m.name || '?').charAt(0).toUpperCase()}</span>
                            <div className="ac-info">
                              <span className="ac-name">{m.email}</span>
                              <span className="ac-email">{m.name}</span>
                            </div>
                            <span className="ac-badge">🏢 {m.group_of}</span>
                          </div>
                        ))}
                      </>
                    )}
                    {ccDropdownData.contacts.length > 0 && (
                      <>
                        <div className="ac-section-header">Registry Contacts</div>
                        {ccDropdownData.contacts.map(c => (
                          <div
                            key={`cc-reg-${c.email}`}
                            className="autocomplete-item"
                            onClick={() => handleSelectCcDropdownItem(c.email)}
                          >
                            <span className="ac-avatar">{(c.name || '?').charAt(0).toUpperCase()}</span>
                            <div className="ac-info">
                              <span className="ac-name">{c.email}</span>
                              <span className="ac-email">{c.name}</span>
                            </div>
                            {c.group_of && <span className="ac-badge">🏢 {c.group_of}</span>}
                          </div>
                        ))}
                      </>
                    )}
                    {ccDropdownData.recent.length > 0 && (
                      <>
                        <div className="ac-section-header">Recent Recipients</div>
                        {ccDropdownData.recent.map(r => (
                          <div
                            key={`cc-rec-${r.email}`}
                            className="autocomplete-item"
                            onClick={() => handleSelectCcDropdownItem(r.email)}
                          >
                            <span className="ac-avatar">🕒</span>
                            <div className="ac-info">
                              <span className="ac-name">{r.email}</span>
                              <span className="ac-email">{r.name || 'Recent dispatch'}</span>
                            </div>
                            <span className="ac-badge">{r.count}x</span>
                          </div>
                        ))}
                      </>
                    )}
                  </div>
                )}
              </div>
              {ccGhostSuggestions.length > 0 && (
                <div className="ghost-suggestions-row" aria-label="Suggested CC recipients">
                  <span className="ghost-suggestions-label">Suggested:</span>
                  {ccGhostSuggestions.map(s => {
                    const tooltip = `${s.name ? `${s.name} · ` : ''}${s.source_label}${s.frequency > 0 ? ` (${s.frequency}x)` : ''} — click to add to CC`;
                    return (
                      <button
                        key={`cc-ghost-${s.email}`}
                        type="button"
                        className="ghost-pill"
                        title={tooltip}
                        onClick={() => handleAddCcGhost(s.email)}
                      >
                        <span>+ {s.email}</span>
                        <span className="ghost-pill-tag">{s.source_label}</span>
                      </button>
                    );
                  })}
                  {ccGhostSuggestions.length >= 2 && (
                    <button
                      type="button"
                      className="ghost-pill ghost-pill-all"
                      title="Append all suggested emails to CC"
                      onClick={handleAddAllCcGhosts}
                    >
                      + Add all ({ccGhostSuggestions.length})
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          <div>
            {/* Group Filter */}
            <div className="form-group" ref={groupDropRef}>
              <label>Group Filter</label>
              <div className="autocomplete-wrapper">
                <input
                  type="text"
                  value={groupFilter}
                  onChange={e => { setGroupFilter(e.target.value); setActiveDropdown('group'); }}
                  onFocus={() => { if (distinctGroups.length > 0) setActiveDropdown('group'); }}
                  placeholder="Filter by group (optional)..."
                  autoComplete="off"
                />
                {groupFilter && (
                  <button
                    type="button"
                    className="search-clear"
                    style={{ position: 'absolute', right: '8px', top: '50%', transform: 'translateY(-50%)' }}
                    onClick={() => { setGroupFilter(''); setActiveDropdown(null); }}
                  >
                    ✕
                  </button>
                )}
                {activeDropdown === 'group' && filteredGroups.length > 0 && (
                  <div className="autocomplete-dropdown">
                    {filteredGroups.map(g => (
                      <div key={g} className="autocomplete-item" onClick={() => { setGroupFilter(g); setActiveDropdown(null); }}>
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
                      className="secondary-btn"
                      style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem', borderColor: '#22c55e', color: '#4ade80' }} 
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
                      className="secondary-btn"
                      style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem', borderColor: '#ef4444', color: '#f87171' }} 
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
                      className="secondary-btn"
                      style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem', borderColor: '#f59e0b', color: '#fbbf24' }} 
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
                  <span className="preview-value">{isCustomized ? manualSubject : interpolate(currentBillType.subject)}</span>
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
                isCustomized ? manualBody : interpolate(currentBillType.body)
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
              <button type="button" className="secondary-btn" onClick={handleSkipAndDispatch}>Skip & Send</button>
              <button type="button" className="primary-btn" style={{ width: 'auto' }} onClick={handleSaveAndDispatch}>Save & Send</button>
            </div>
          </div>
        </div>
      )}

      {/* Update Client Registry Details Modal */}
      {showUpdatePrompt && diffData && (
        <div className="modal-overlay" onClick={handleSkipUpdateAndDispatch}>
          <div className="modal-form glass-panel animate-fade-in" style={{ maxWidth: '540px' }} onClick={e => e.stopPropagation()}>
            <div className="confirm-icon" style={{ fontSize: '2.5rem', marginBottom: '1rem', textAlign: 'center' }}>🔄</div>
            <h3 style={{ textAlign: 'center', marginBottom: '0.5rem' }}>Update Registry Records?</h3>
            <p className="text-muted" style={{ margin: '0.5rem 0 1.5rem', fontSize: '0.85rem', lineHeight: 1.5, textAlign: 'center' }}>
              We detected changes for existing client <strong style={{ color: 'var(--text-light)' }}>{receiverName}</strong>. 
              Select which details to sync to the Registry:
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '1.5rem' }}>
              {diffData.email && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(255,255,255,0.02)', padding: '0.5rem 0.75rem', borderRadius: '8px', border: '1px solid var(--glass-border)' }}>
                  <div style={{ flex: 1 }}>
                    <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'block' }}>Email Address</span>
                    <span style={{ fontSize: '0.8rem', textDecoration: 'line-through', opacity: 0.5 }}>{diffData.email.old || '—'}</span>
                    <span style={{ fontSize: '0.85rem', color: 'var(--primary)', marginLeft: '0.5rem' }}>➔ {diffData.email.new}</span>
                  </div>
                  <input 
                    type="checkbox" 
                    checked={updateFields.email} 
                    onChange={e => setUpdateFields(prev => ({ ...prev, email: e.target.checked }))} 
                  />
                </div>
              )}

              {diffData.phone && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(255,255,255,0.02)', padding: '0.5rem 0.75rem', borderRadius: '8px', border: '1px solid var(--glass-border)' }}>
                  <div style={{ flex: 1 }}>
                    <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'block' }}>Phone Number</span>
                    <span style={{ fontSize: '0.8rem', textDecoration: 'line-through', opacity: 0.5 }}>{diffData.phone.old || '—'}</span>
                    <span style={{ fontSize: '0.85rem', color: 'var(--primary)', marginLeft: '0.5rem' }}>➔ {diffData.phone.new}</span>
                  </div>
                  <input 
                    type="checkbox" 
                    checked={updateFields.phone} 
                    onChange={e => setUpdateFields(prev => ({ ...prev, phone: e.target.checked }))} 
                  />
                </div>
              )}

              {diffData.group_of && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(255,255,255,0.02)', padding: '0.5rem 0.75rem', borderRadius: '8px', border: '1px solid var(--glass-border)' }}>
                  <div style={{ flex: 1 }}>
                    <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'block' }}>Group / Parent</span>
                    <span style={{ fontSize: '0.8rem', textDecoration: 'line-through', opacity: 0.5 }}>{diffData.group_of.old || '—'}</span>
                    <span style={{ fontSize: '0.85rem', color: 'var(--primary)', marginLeft: '0.5rem' }}>➔ {diffData.group_of.new}</span>
                  </div>
                  <input 
                    type="checkbox" 
                    checked={updateFields.group_of} 
                    onChange={e => setUpdateFields(prev => ({ ...prev, group_of: e.target.checked }))} 
                  />
                </div>
              )}

              {diffData.cc && (
                <div style={{ background: 'rgba(255,255,255,0.02)', padding: '0.75rem', borderRadius: '8px', border: '1px solid var(--glass-border)' }}>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.25rem' }}>CC Email (Carbon Copy)</span>
                  <div style={{ marginBottom: '0.5rem' }}>
                    <span style={{ fontSize: '0.8rem', textDecoration: 'line-through', opacity: 0.5 }}>{diffData.cc.old || '—'}</span>
                    <span style={{ fontSize: '0.85rem', color: 'var(--primary)', marginLeft: '0.5rem' }}>➔ {diffData.cc.new}</span>
                  </div>
                  <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.5rem' }}>
                    <label style={{ fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.25rem', cursor: 'pointer' }}>
                      <input type="radio" name="ccAction" value="append" checked={ccAction === 'append'} onChange={() => setCcAction('append')} />
                      Append
                    </label>
                    <label style={{ fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.25rem', cursor: 'pointer' }}>
                      <input type="radio" name="ccAction" value="replace" checked={ccAction === 'replace'} onChange={() => setCcAction('replace')} />
                      Replace
                    </label>
                    <label style={{ fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.25rem', cursor: 'pointer' }}>
                      <input type="radio" name="ccAction" value="skip" checked={ccAction === 'skip'} onChange={() => setCcAction('skip')} />
                      Keep Existing
                    </label>
                  </div>
                </div>
              )}
            </div>

            <div className="modal-actions" style={{ justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button type="button" className="secondary-btn" onClick={handleSkipUpdateAndDispatch}>Skip Update & Send</button>
              <button type="button" className="primary-btn" style={{ width: 'auto' }} onClick={handleExecuteUpdateAndDispatch}>Update & Send</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
