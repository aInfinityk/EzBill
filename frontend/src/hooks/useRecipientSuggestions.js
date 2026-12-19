// Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
import { useState, useEffect } from 'react';

const API_BASE = '/api';

export function useRecipientSuggestions({ isActive = true, email = '', name = '', group = '' } = {}) {
  const [associatedSuggestions, setAssociatedSuggestions] = useState([]);
  const [recentRecipients, setRecentRecipients] = useState([]);

  useEffect(() => {
    if (isActive === false) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const params = new URLSearchParams();
      if (email.trim()) params.set('email', email.trim());
      if (name.trim()) params.set('name', name.trim());
      if (group.trim()) params.set('group', group.trim());

      fetch(`${API_BASE}/recipient-suggestions?${params.toString()}`, {
        signal: controller.signal,
      })
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
        .then((data) => {
          setAssociatedSuggestions(Array.isArray(data?.associated) ? data.associated : []);
          setRecentRecipients(Array.isArray(data?.recent_recipients) ? data.recent_recipients : []);
        })
        .catch((err) => {
          if (err.name !== 'AbortError') {
            console.error('Failed to load recipient suggestions:', err);
          }
        });
    }, 150);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [isActive, email, name, group]);

  return { associatedSuggestions, recentRecipients };
}
