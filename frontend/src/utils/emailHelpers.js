// Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.

export const COMPLETE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function parseEmailList(raw) {
  return (raw || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function getActiveCcSegment(raw) {
  const parts = (raw || '').split(',');
  const segment = (parts[parts.length - 1] || '').trim();
  const prefix = parts
    .slice(0, -1)
    .map((s) => s.trim())
    .filter(Boolean);
  return { prefix, segment };
}

export function replaceActiveCcSegment(raw, emailsToAdd, excludeEmail = '') {
  const { prefix } = getActiveCcSegment(raw);
  const additions = Array.isArray(emailsToAdd) ? emailsToAdd : [emailsToAdd];
  const seen = new Set(prefix.map((e) => e.toLowerCase()));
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
}

export function appendEmailsToCc(raw, emailsToAdd, excludeEmail = '') {
  const existing = parseEmailList(raw);
  const additions = Array.isArray(emailsToAdd) ? emailsToAdd : [emailsToAdd];
  const seen = new Set(existing.map((e) => e.toLowerCase()));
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
}

export function interpolateTemplate(text, companyName = '', receiverName = '') {
  if (!text) return text;
  const company = companyName || 'EzBill';
  return text
    .replaceAll('{company}', company)
    .replaceAll('{name}', receiverName || '[Name]');
}
