# Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
"""
test_repositories.py — Unit tests for clients, history, and suggestions repositories.
"""

from repositories import clients, history, suggestions


def test_client_crud_and_group_of():
    created = clients.add_client(
        {
            "name": "Acme Corp",
            "email": "billing@acme.com",
            "cc": "accounts@acme.com",
            "phone": "9876543210",
            "group_of": "Enterprise",
        }
    )
    assert created is not None
    assert created["name"] == "Acme Corp"
    assert created["group_of"] == "Enterprise"

    all_rows = clients.get_all_clients()
    assert len(all_rows) == 1
    assert all_rows[0]["id"] == created["id"]

    updated = clients.update_client(created["id"], {"group_of": "VIP", "cc": "cfo@acme.com"})
    assert updated["group_of"] == "VIP"
    assert updated["cc"] == "cfo@acme.com"
    assert updated["name"] == "Acme Corp"

    matches = clients.search_clients("acme")
    assert len(matches) == 1

    assert clients.delete_client(created["id"]) is True
    assert clients.delete_client(created["id"]) is False
    assert clients.get_all_clients() == []


def test_client_batch_operations():
    added = clients.add_clients_batch(
        [
            {"name": "Alpha", "email": "a@example.com", "group_of": "G1"},
            {"name": "", "email": "skip@example.com"},
            {"name": "Beta", "email": "b@example.com", "group_of": "G1"},
        ]
    )
    assert len(added) == 2

    updated = clients.update_clients_batch(
        [
            {"id": added[0]["id"], "phone": "1112223333"},
            {"id": "nonexistent", "phone": "000"},
        ]
    )
    assert len(updated) == 1
    assert updated[0]["phone"] == "1112223333"

    deleted_count = clients.delete_clients_batch([c["id"] for c in added])
    assert deleted_count == 2
    assert clients.get_all_clients() == []


def test_analyze_csv_classification():
    clients.add_client({"name": "Existing Co", "email": "dup@existing.com", "group_of": "GroupA"})

    csv_bytes = (
        b"Party Name,E-Mail,CC Email,Mobile,Group\n"
        b"Existing Co,other@existing.com,,,GroupA\n"
        b"Different Name,dup@existing.com,,,\n"
        b",anon@newco.com,cc@newco.com,999,GroupB\n"
        b",,,\n"
        b"Fresh Client,fresh@newco.com,,123,GroupB\n"
    )

    records = clients.analyze_csv(csv_bytes)
    assert len(records) == 5
    assert records[0]["status"] == "duplicate"
    assert records[1]["status"] == "duplicate"
    assert records[2]["status"] == "missing_name"
    assert records[2]["suggested_name"] == "anon"
    assert records[3]["status"] == "invalid"
    assert records[4]["status"] == "valid"
    assert records[4]["group_of"] == "GroupB"


def test_recipient_suggestions_ranking_and_public_domain_exclusion():
    clients.add_clients_batch(
        [
            {
                "name": "Target Co",
                "email": "to@corp.example.com",
                "cc": "savedcc@corp.example.com",
                "group_of": "NorthZone",
            },
            {
                "name": "Group Peer",
                "email": "peer@other.org",
                "cc": "peercc@other.org",
                "group_of": "NorthZone",
            },
            {
                "name": "Domain Peer",
                "email": "dompeer@corp.example.com",
                "group_of": "SouthZone",
            },
            {
                "name": "Gmail User",
                "email": "user1@gmail.com",
                "group_of": "Retail",
            },
            {
                "name": "Other Gmail User",
                "email": "user2@gmail.com",
                "group_of": "OtherRetail",
            },
        ]
    )

    history.log_dispatch(
        task_id="t1",
        sender_email="sender@biz.com",
        recipient_name="Target Co",
        recipient_email="to@corp.example.com",
        cc_email="usual@corp.example.com",
        template_name="Standard",
        file_names="inv1.pdf",
        status="success",
    )
    history.log_dispatch(
        task_id="t2",
        sender_email="sender@biz.com",
        recipient_name="Other",
        recipient_email="primary@partner.com",
        cc_email="to@corp.example.com, reverse@partner.com",
        template_name="Standard",
        file_names="inv2.pdf",
        status="success",
    )

    result = suggestions.get_recipient_suggestions(email="to@corp.example.com")
    associated_emails = [item["email"] for item in result["associated"]]
    sources = {item["email"]: item["source"] for item in result["associated"]}

    # Tier 1: history_cc (direct usual CC and reverse co-recipient)
    assert sources["usual@corp.example.com"] == "history_cc"
    assert sources["reverse@partner.com"] == "history_cc"
    assert sources["primary@partner.com"] == "history_cc"
    # Tier 2: saved CC
    assert sources["savedcc@corp.example.com"] == "client_cc"
    # Tier 3: group_peer
    assert sources["peer@other.org"] == "group_peer"
    assert sources["peercc@other.org"] == "group_peer"
    # Tier 4: corporate domain_peer
    assert sources["dompeer@corp.example.com"] == "domain_peer"

    # Rank order check: history_cc ahead of client_cc ahead of group_peer ahead of domain_peer
    assert associated_emails.index("usual@corp.example.com") < associated_emails.index("savedcc@corp.example.com")
    assert associated_emails.index("savedcc@corp.example.com") < associated_emails.index("peer@other.org")
    assert associated_emails.index("peer@other.org") < associated_emails.index("dompeer@corp.example.com")

    # Public domains must NOT generate domain_peer suggestions
    gmail_res = suggestions.get_recipient_suggestions(email="user1@gmail.com")
    assert all(item["email"] != "user2@gmail.com" for item in gmail_res["associated"])

    # Recent recipients populated
    assert len(result["recent_recipients"]) >= 3


def test_history_log_and_pagination():
    for idx in range(5):
        history.log_dispatch(
            task_id=f"task-{idx}",
            sender_email="s@example.com",
            recipient_name=f"Client {idx}",
            recipient_email=f"c{idx}@example.com",
            cc_email="",
            template_name="Standard",
            file_names=f"bill_{idx}.pdf",
            status="success",
        )

    page1 = history.get_history(limit=2, offset=0)
    page2 = history.get_history(limit=2, offset=2)
    assert len(page1) == 2
    assert len(page2) == 2
    assert page1[0]["task_id"] == "task-4"
    assert page2[0]["task_id"] == "task-2"
