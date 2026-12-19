// Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.

export function ToGhostSuggestionsRow({ suggestions, ccEmailSet, onSelectTo, onAddCc }) {
  if (!suggestions || suggestions.length === 0) return null;

  return (
    <div className="ghost-suggestions-row" aria-label="Related email suggestions">
      <span className="ghost-suggestions-label">Related:</span>
      {suggestions.map((s) => {
        const alreadyInCc = ccEmailSet.has(s.email.toLowerCase());
        const tooltip = `${s.name ? `${s.name} · ` : ''}${s.source_label}${s.frequency > 0 ? ` (${s.frequency}x)` : ''}`;
        return (
          <div key={`to-ghost-${s.email}`} className="ghost-pill-group" title={tooltip}>
            <button
              type="button"
              className="ghost-pill-main"
              onClick={() => onSelectTo(s)}
            >
              <span>{s.email}</span>
              <span className="ghost-pill-tag">{s.source_label}</span>
            </button>
            {!alreadyInCc && (
              <button
                type="button"
                className="ghost-pill-cc"
                title={`Add ${s.email} to CC`}
                onClick={() => onAddCc(s.email)}
              >
                +CC
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function CcGhostSuggestionsRow({ suggestions, onAddCc, onAddAllCc }) {
  if (!suggestions || suggestions.length === 0) return null;

  return (
    <div className="ghost-suggestions-row" aria-label="Suggested CC recipients">
      <span className="ghost-suggestions-label">Suggested:</span>
      {suggestions.map((s) => {
        const tooltip = `${s.name ? `${s.name} · ` : ''}${s.source_label}${s.frequency > 0 ? ` (${s.frequency}x)` : ''} — click to add to CC`;
        return (
          <button
            key={`cc-ghost-${s.email}`}
            type="button"
            className="ghost-pill"
            title={tooltip}
            onClick={() => onAddCc(s.email)}
          >
            <span>+ {s.email}</span>
            <span className="ghost-pill-tag">{s.source_label}</span>
          </button>
        );
      })}
      {suggestions.length >= 2 && (
        <button
          type="button"
          className="ghost-pill ghost-pill-all"
          title="Append all suggested emails to CC"
          onClick={onAddAllCc}
        >
          + Add all ({suggestions.length})
        </button>
      )}
    </div>
  );
}
