# Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
"""
repositories/suggestions.py — Smart 4-tier recipient & co-recipient suggestions.
"""

import config
import db


def split_emails(raw: str) -> list:
    """Splits a comma/semicolon-separated email string into clean, valid-looking emails."""
    if not raw:
        return []
    result = []
    for chunk in raw.replace(";", ",").split(","):
        addr = chunk.strip()
        if addr and "@" in addr and not addr.startswith("@") and not addr.endswith("@"):
            result.append(addr)
    return result


def get_recipient_suggestions(email: str = "", name: str = "", group: str = "", limit: int = 12) -> dict:
    """Returns deduplicated, ranked associated co-recipient suggestions and recent history recipients.

    Ranking order for `associated`:
      1. Usual co-recipients from `dispatch_history` (CCs sent alongside this To email or name,
         plus co-recipients from dispatches where this email appeared in CC).
      2. Saved `cc` from matching Registry client records.
      3. Same `group_of` peers from Registry (primary emails ranked ahead of peer CCs).
      4. Same non-public corporate email domain peers from Registry.
    """
    email_norm = (email or "").strip().lower()
    name_norm = (name or "").strip().lower()
    group_norm = (group or "").strip().lower()
    safe_limit = max(1, min(int(limit or 12), 50))

    conn = db.get_conn()
    try:
        client_rows = conn.execute(
            "SELECT id, name, email, cc, group_of FROM clients"
        ).fetchall()
        history_rows = conn.execute(
            """SELECT recipient_name, recipient_email, cc_email, dispatched_at
               FROM dispatch_history
               WHERE COALESCE(status, '') != 'failed'
               ORDER BY dispatched_at DESC
               LIMIT 500"""
        ).fetchall()
    finally:
        conn.close()

    clients = [dict(r) for r in client_rows]
    history = [dict(r) for r in history_rows]

    email_meta = {}
    for c in clients:
        c_email = (c.get("email") or "").strip()
        if c_email:
            email_meta.setdefault(
                c_email.lower(),
                {
                    "name": (c.get("name") or "").strip(),
                    "group_of": (c.get("group_of") or "").strip(),
                },
            )

    matching_clients = []
    for c in clients:
        c_email_l = (c.get("email") or "").strip().lower()
        c_name_l = (c.get("name") or "").strip().lower()
        if (email_norm and c_email_l == email_norm) or (name_norm and c_name_l == name_norm):
            matching_clients.append(c)

    active_groups = set()
    if group_norm:
        active_groups.add(group_norm)
    for c in matching_clients:
        g = (c.get("group_of") or "").strip().lower()
        if g:
            active_groups.add(g)

    active_domain = ""
    domain_candidates = []
    if email_norm and "@" in email_norm:
        domain_candidates.append(email_norm.rsplit("@", 1)[-1].strip().lower())
    for c in matching_clients:
        ce = (c.get("email") or "").strip().lower()
        if ce and "@" in ce:
            domain_candidates.append(ce.rsplit("@", 1)[-1].strip().lower())
    for dom in domain_candidates:
        if dom and "." in dom and dom not in config.PUBLIC_EMAIL_DOMAINS:
            active_domain = dom
            break

    ranked = {}

    def _upsert(
        addr: str,
        source: str,
        source_label: str,
        score: int,
        freq_delta: int = 0,
        meta_name: str = "",
        meta_group: str = "",
    ):
        addr_clean = addr.strip()
        addr_l = addr_clean.lower()
        if not addr_l or addr_l == email_norm:
            return
        known = email_meta.get(addr_l, {})
        resolved_name = meta_name or known.get("name", "")
        resolved_group = meta_group or known.get("group_of", "")

        existing = ranked.get(addr_l)
        if not existing:
            ranked[addr_l] = {
                "email": addr_clean,
                "name": resolved_name,
                "group_of": resolved_group,
                "source": source,
                "source_label": source_label,
                "frequency": freq_delta,
                "_score": score,
            }
        else:
            if freq_delta:
                existing["frequency"] += freq_delta
            if score > existing["_score"]:
                existing["source"] = source
                existing["source_label"] = source_label
                existing["_score"] = score
            if not existing["name"] and resolved_name:
                existing["name"] = resolved_name
            if not existing["group_of"] and resolved_group:
                existing["group_of"] = resolved_group

    # 1. Usual co-recipients from dispatch_history
    if email_norm or name_norm:
        co_counts = {}
        for row in history:
            r_email = (row.get("recipient_email") or "").strip()
            r_email_l = r_email.lower()
            r_name = (row.get("recipient_name") or "").strip()
            r_name_l = r_name.lower()
            cc_list = split_emails(row.get("cc_email") or "")
            cc_lower_set = {a.lower() for a in cc_list}

            direct_match = (
                (email_norm and r_email_l == email_norm)
                or (name_norm and r_name_l == name_norm)
            )
            if direct_match:
                if r_email and "@" in r_email and r_email_l != email_norm:
                    entry = co_counts.setdefault(
                        r_email_l, {"email": r_email, "count": 0, "direct": True, "name": r_name}
                    )
                    entry["count"] += 1
                    entry["direct"] = True
                    if not entry["name"] and r_name:
                        entry["name"] = r_name
                for cc_addr in cc_list:
                    key = cc_addr.lower()
                    if key == email_norm:
                        continue
                    entry = co_counts.setdefault(
                        key, {"email": cc_addr, "count": 0, "direct": True, "name": ""}
                    )
                    entry["count"] += 1
                    entry["direct"] = True
            elif email_norm and email_norm in cc_lower_set:
                if r_email and r_email_l != email_norm:
                    entry = co_counts.setdefault(
                        r_email_l, {"email": r_email, "count": 0, "direct": False, "name": r_name}
                    )
                    entry["count"] += 1
                    if not entry["name"] and r_name:
                        entry["name"] = r_name
                for cc_addr in cc_list:
                    key = cc_addr.lower()
                    if key == email_norm:
                        continue
                    entry = co_counts.setdefault(
                        key, {"email": cc_addr, "count": 0, "direct": False, "name": ""}
                    )
                    entry["count"] += 1

        for info in co_counts.values():
            base = 400 if info["direct"] else 350
            label = "Usual CC" if info["direct"] else "Usual Co-Recipient"
            _upsert(
                info["email"],
                source="history_cc",
                source_label=label,
                score=base + min(info["count"] * 10, 90),
                freq_delta=info["count"],
                meta_name=info["name"],
            )

    # 2. Saved Email & CC from matching Registry client records
    for c in matching_clients:
        c_name = (c.get("name") or "").strip()
        c_group = (c.get("group_of") or "").strip()
        c_email = (c.get("email") or "").strip()
        if c_email and "@" in c_email and c_email.lower() != email_norm:
            _upsert(
                c_email,
                source="client_email",
                source_label="Saved Email",
                score=320,
                meta_name=c_name,
                meta_group=c_group,
            )
        for cc_addr in split_emails(c.get("cc") or ""):
            _upsert(
                cc_addr,
                source="client_cc",
                source_label="Saved CC",
                score=300,
                meta_group=c_group,
            )

    # 3. Same group_of peers from Registry
    if active_groups:
        for c in clients:
            c_group = (c.get("group_of") or "").strip()
            if c_group and c_group.lower() in active_groups:
                c_name = (c.get("name") or "").strip()
                c_email = (c.get("email") or "").strip()
                if c_email and "@" in c_email:
                    _upsert(
                        c_email,
                        source="group_peer",
                        source_label="Same Group",
                        score=200,
                        meta_name=c_name,
                        meta_group=c_group,
                    )
                for cc_addr in split_emails(c.get("cc") or ""):
                    _upsert(
                        cc_addr,
                        source="group_peer",
                        source_label="Same Group",
                        score=190,
                        meta_group=c_group,
                    )

    # 4. Same non-public corporate domain peers from Registry
    if active_domain:
        domain_suffix = f"@{active_domain}"
        for c in clients:
            c_name = (c.get("name") or "").strip()
            c_group = (c.get("group_of") or "").strip()
            c_email = (c.get("email") or "").strip()
            if c_email and c_email.lower().endswith(domain_suffix):
                _upsert(
                    c_email,
                    source="domain_peer",
                    source_label="Same Domain",
                    score=100,
                    meta_name=c_name,
                    meta_group=c_group,
                )
            for cc_addr in split_emails(c.get("cc") or ""):
                if cc_addr.lower().endswith(domain_suffix):
                    _upsert(
                        cc_addr,
                        source="domain_peer",
                        source_label="Same Domain",
                        score=90,
                        meta_group=c_group,
                    )

    associated = sorted(
        ranked.values(),
        key=lambda item: (-item["_score"], -item["frequency"], item["email"].lower()),
    )[:safe_limit]
    for item in associated:
        item.pop("_score", None)

    recent_map = {}
    for row in history:
        ts = row.get("dispatched_at") or ""
        r_email = (row.get("recipient_email") or "").strip()
        r_name = (row.get("recipient_name") or "").strip()
        if r_email and "@" in r_email:
            key = r_email.lower()
            known = email_meta.get(key, {})
            if key not in recent_map:
                recent_map[key] = {
                    "email": r_email,
                    "name": r_name or known.get("name", ""),
                    "group_of": known.get("group_of", ""),
                    "count": 1,
                    "last_dispatched_at": ts,
                }
            else:
                recent_map[key]["count"] += 1
        for cc_addr in split_emails(row.get("cc_email") or ""):
            key = cc_addr.lower()
            known = email_meta.get(key, {})
            if key not in recent_map:
                recent_map[key] = {
                    "email": cc_addr,
                    "name": known.get("name", ""),
                    "group_of": known.get("group_of", ""),
                    "count": 1,
                    "last_dispatched_at": ts,
                }
            else:
                recent_map[key]["count"] += 1

    recent_recipients = list(recent_map.values())[:25]

    return {
        "associated": associated,
        "recent_recipients": recent_recipients,
    }
