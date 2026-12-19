// Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
import { useState, useEffect, useMemo, useCallback, useRef } from 'react';

const API_BASE = '/api';

export function useRegistry({ isActive = true, onError } = {}) {
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const wasActiveRef = useRef(false);
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  const refreshRegistry = useCallback(async (signal) => {
    try {
      const res = await fetch(`${API_BASE}/registry`, signal ? { signal } : undefined);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const list = Array.isArray(data) ? data : [];
      setClients(list);
      return list;
    } catch (err) {
      if (err.name === 'AbortError') return null;
      console.error('Failed to load registry:', err);
      onErrorRef.current?.(err);
      return null;
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (isActive === false) {
      wasActiveRef.current = false;
      return;
    }
    const controller = new AbortController();
    wasActiveRef.current = true;
    refreshRegistry(controller.signal);
    return () => controller.abort();
  }, [isActive, refreshRegistry]);

  const {
    distinctGroups,
    groupCounts,
    groupMembersByName,
    groupCanonicalByLower,
  } = useMemo(() => {
    const counts = new Map();
    const byGroup = new Map();
    const canonical = new Map();

    for (const c of clients) {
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
  }, [clients]);

  return {
    clients,
    setClients,
    loading,
    refreshRegistry,
    distinctGroups,
    groupCounts,
    groupMembersByName,
    groupCanonicalByLower,
  };
}
