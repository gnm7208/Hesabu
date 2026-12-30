from server.tests.helpers import add_member, auth_headers, create_group, register_user


def test_add_manual_contribution(client):
    token, _ = register_user(client, "manual@example.com")
    group = create_group(client, token, amount_cents=200000)
    member = add_member(client, token, group["id"], phone="0722111222")

    resp = client.post(
        f"/api/v1/groups/{group['id']}/contributions",
        headers=auth_headers(token),
        json={
            "group_member_id": member["id"],
            "amount_cents": 200000,
            "method": "cash",
            "contributed_at": "2026-08-01T09:00:00",
        },
    )
    assert resp.status_code == 201
    data = resp.get_json()
    assert data["amount_cents"] == 200000
    assert data["match_confidence"] == "manual"


def test_add_contribution_unknown_member(client):
    token, _ = register_user(client, "unknownmember@example.com")
    group = create_group(client, token)
    resp = client.post(
        f"/api/v1/groups/{group['id']}/contributions",
        headers=auth_headers(token),
        json={
            "group_member_id": "does-not-exist",
            "amount_cents": 200000,
            "contributed_at": "2026-08-01T09:00:00",
        },
    )
    assert resp.status_code == 404


def test_import_contributions_matches_and_flags_unmatched(client):
    token, _ = register_user(client, "importer@example.com")
    group = create_group(client, token, amount_cents=200000)
    add_member(client, token, group["id"], full_name="Grace Wanjiru", phone="254712345671")

    raw_text = (
        "QAR7A1B2C3 Confirmed. You have received Ksh2,000.00 from GRACE WANJIRU "
        "254712345671 on 3/8/26 at 9:15 AM. New M-PESA balance is Ksh18,450.00.\n"
        "RJ45D4E5F6 Confirmed. Ksh1,000.00 received from A STRANGER 254799999999 "
        "on 4/8/26 at 10:00 AM. Account Number CHAMA. New Utility balance is Ksh1.00.\n"
        "not a real message at all"
    )
    resp = client.post(
        f"/api/v1/groups/{group['id']}/contributions/import",
        headers=auth_headers(token),
        json={"raw_text": raw_text},
    )
    assert resp.status_code == 201
    data = resp.get_json()
    assert len(data["imported"]) == 2
    confidences = {row["match_confidence"] for row in data["imported"]}
    assert confidences == {"auto", "unmatched"}
    assert data["duplicate_count"] == 0
    assert data["unparsed"] == []


def test_import_contributions_skips_duplicate_mpesa_codes(client):
    token, _ = register_user(client, "dupimport@example.com")
    group = create_group(client, token)
    add_member(client, token, group["id"], full_name="Grace Wanjiru", phone="254712345671")

    raw_text = (
        "QAR7A1B2C3 Confirmed. You have received Ksh2,000.00 from GRACE WANJIRU "
        "254712345671 on 3/8/26 at 9:15 AM. New M-PESA balance is Ksh18,450.00."
    )
    client.post(
        f"/api/v1/groups/{group['id']}/contributions/import",
        headers=auth_headers(token),
        json={"raw_text": raw_text},
    )
    resp = client.post(
        f"/api/v1/groups/{group['id']}/contributions/import",
        headers=auth_headers(token),
        json={"raw_text": raw_text},
    )
    data = resp.get_json()
    assert len(data["imported"]) == 0
    assert data["duplicate_count"] == 1


def test_import_requires_treasurer(client):
    token_owner, _ = register_user(client, "owner4@example.com")
    token_other, _ = register_user(client, "other4@example.com")
    group = create_group(client, token_owner)
    resp = client.post(
        f"/api/v1/groups/{group['id']}/contributions/import",
        headers=auth_headers(token_other),
        json={"raw_text": "irrelevant"},
    )
    assert resp.status_code == 403


def test_resolve_unmatched_contribution(client):
    token, _ = register_user(client, "resolver@example.com")
    group = create_group(client, token)
    member = add_member(client, token, group["id"], full_name="Late Signup", phone="254712345671")

    raw_text = (
        "QAR7A1B2C3 Confirmed. You have received Ksh2,000.00 from LATE SIGNUP "
        "254799999999 on 3/8/26 at 9:15 AM. New M-PESA balance is Ksh18,450.00."
    )
    imported = client.post(
        f"/api/v1/groups/{group['id']}/contributions/import",
        headers=auth_headers(token),
        json={"raw_text": raw_text},
    ).get_json()["imported"][0]
    assert imported["match_confidence"] == "unmatched"

    resp = client.patch(
        f"/api/v1/groups/{group['id']}/contributions/{imported['id']}/resolve",
        headers=auth_headers(token),
        json={"group_member_id": member["id"]},
    )
    assert resp.status_code == 200
    data = resp.get_json()
    assert data["match_confidence"] == "resolved"
    assert data["group_member_id"] == member["id"]


def test_resolve_already_matched_contribution_rejected(client):
    token, _ = register_user(client, "resolvematched@example.com")
    group = create_group(client, token)
    member = add_member(client, token, group["id"], phone="0722111222")
    contribution = client.post(
        f"/api/v1/groups/{group['id']}/contributions",
        headers=auth_headers(token),
        json={
            "group_member_id": member["id"],
            "amount_cents": 200000,
            "method": "cash",
            "contributed_at": "2026-08-01T09:00:00",
        },
    ).get_json()

    resp = client.patch(
        f"/api/v1/groups/{group['id']}/contributions/{contribution['id']}/resolve",
        headers=auth_headers(token),
        json={"group_member_id": member["id"]},
    )
    assert resp.status_code == 400


def test_resolve_requires_treasurer(client):
    token_owner, _ = register_user(client, "owner6@example.com")
    token_other, _ = register_user(client, "other6@example.com")
    group = create_group(client, token_owner)
    resp = client.patch(
        f"/api/v1/groups/{group['id']}/contributions/does-not-exist/resolve",
        headers=auth_headers(token_other),
        json={"group_member_id": "irrelevant"},
    )
    assert resp.status_code == 403


def test_arrears_reflects_unpaid_members(client):
    token, _ = register_user(client, "arrears@example.com")
    group = create_group(client, token, amount_cents=200000, frequency="monthly")
    member = add_member(client, token, group["id"], full_name="Unpaid Member", phone="0722555666")

    resp = client.get(f"/api/v1/groups/{group['id']}/arrears", headers=auth_headers(token))
    assert resp.status_code == 200
    data = resp.get_json()
    unpaid = next(r for r in data if r["group_member_id"] == member["id"])
    assert unpaid["arrears_cents"] == 200000
    assert unpaid["paid_cents"] == 0


def test_arrears_zero_after_full_payment(client):
    token, _ = register_user(client, "paidup@example.com")
    group = create_group(client, token, amount_cents=200000, frequency="monthly")
    member = add_member(client, token, group["id"], full_name="Paid Member", phone="0722555667")

    client.post(
        f"/api/v1/groups/{group['id']}/contributions",
        headers=auth_headers(token),
        json={
            "group_member_id": member["id"],
            "amount_cents": 200000,
            "method": "cash",
            "contributed_at": "2026-08-01T09:00:00",
        },
    )

    resp = client.get(f"/api/v1/groups/{group['id']}/arrears", headers=auth_headers(token))
    data = resp.get_json()
    paid = next(r for r in data if r["group_member_id"] == member["id"])
    assert paid["arrears_cents"] == 0


def _import_hidden(client, token, group, sender):
    resp = client.post(
        f"/api/v1/groups/{group['id']}/contributions/import",
        headers=auth_headers(token),
        json={
            "raw_text": f"TCO7A1B2C3 Confirmed. You have received Ksh500.00 from {sender} "
            "0712***671 on 24/3/26 at 2:30 PM. New M-PESA balance is Ksh1,200.00."
        },
    )
    assert resp.status_code == 201
    return resp.get_json()["imported"][0]


def test_hidden_number_matches_when_the_name_agrees(client):
    token, _ = register_user(client, "hidden@example.com")
    group = create_group(client, token)
    member = add_member(client, token, group["id"], "Grace Wanjiru", "254712345671")
    row = _import_hidden(client, token, group, "GRACE WANJIRU")
    assert row["match_confidence"] == "auto"
    assert row["group_member_id"] == member["id"]


def test_hidden_number_is_left_for_review_when_the_name_differs(client):
    token, _ = register_user(client, "hiddenother@example.com")
    group = create_group(client, token)
    add_member(client, token, group["id"], "Grace Wanjiru", "254712345671")
    row = _import_hidden(client, token, group, "PETER OTIENO")
    assert row["match_confidence"] == "unmatched"


def test_hidden_number_is_left_for_review_when_two_members_fit(client):
    token, _ = register_user(client, "hiddentwins@example.com")
    group = create_group(client, token)
    add_member(client, token, group["id"], "Grace Wanjiru", "254712345671")
    add_member(client, token, group["id"], "Mary Wanjiru", "254712999671")
    row = _import_hidden(client, token, group, "J WANJIRU")
    assert row["match_confidence"] == "unmatched"


def test_pasting_the_same_message_twice_records_it_once(client):
    token, _ = register_user(client, "twice@example.com")
    group = create_group(client, token)
    sms = (
        "TCO7A1B2C4 Confirmed. You have received Ksh500.00 from GRACE WANJIRU "
        "0712345671 on 24/3/26 at 2:30 PM. New M-PESA balance is Ksh1,200.00."
    )
    resp = client.post(
        f"/api/v1/groups/{group['id']}/contributions/import",
        headers=auth_headers(token),
        json={"raw_text": f"{sms}\n{sms}"},
    )
    assert resp.status_code == 201
    assert len(resp.get_json()["imported"]) == 1
    assert resp.get_json()["duplicate_count"] == 1


def _import_statement(client, token, group, *payments):
    base = {
        "code": "TCO7A1B2C5",
        "amount_cents": 50000,
        "contributed_at": "2026-03-24T14:30:00",
        "sender_name": "GRACE WANJIRU",
        "phone": "0712***671",
        "details": "Funds from 0712***671 GRACE WANJIRU",
    }
    return client.post(
        f"/api/v1/groups/{group['id']}/contributions/import-statement",
        headers=auth_headers(token),
        json={"payments": [{**base, **payment} for payment in payments]},
    )


def test_statement_payments_keep_the_treasurers_choice(client):
    token, _ = register_user(client, "statement@example.com")
    group = create_group(client, token)
    grace = add_member(client, token, group["id"], "Grace Wanjiru", "254712345671")
    peter = add_member(client, token, group["id"], "Peter Otieno", "254722000111")
    resp = _import_statement(
        client,
        token,
        group,
        {"code": "TCO7A1B2D1", "group_member_id": grace["id"]},
        {"code": "TCO7A1B2D2", "group_member_id": peter["id"]},
        {"code": "TCO7A1B2D3", "group_member_id": None},
        {"code": "tco7a1b2d1", "group_member_id": grace["id"]},
    )
    assert resp.status_code == 201
    data = resp.get_json()
    assert [(r["group_member_id"], r["match_confidence"]) for r in data["imported"]] == [
        (grace["id"], "auto"),
        (peter["id"], "resolved"),
        (None, "unmatched"),
    ]
    assert data["duplicate_count"] == 1
    assert data["imported"][0]["contributed_at"] == "2026-03-24T14:30:00"


def test_statement_payment_with_no_number_is_saved_for_review(client):
    token, _ = register_user(client, "nonumber@example.com")
    group = create_group(client, token)
    resp = _import_statement(client, token, group, {"phone": "", "sender_name": ""})
    assert resp.status_code == 201
    assert resp.get_json()["imported"][0]["match_confidence"] == "unmatched"


def test_statement_import_refuses_another_groups_member_and_saves_nothing(client):
    token, _ = register_user(client, "othergroup@example.com")
    group = create_group(client, token)
    other = create_group(client, token, name="Other")
    stranger = add_member(client, token, other["id"], "Grace Wanjiru", "254712345671")
    resp = _import_statement(
        client,
        token,
        group,
        {"group_member_id": None},
        {"code": "TCO7A1B2C6", "group_member_id": stranger["id"]},
    )
    assert resp.status_code == 404
    listed = client.get(f"/api/v1/groups/{group['id']}/contributions", headers=auth_headers(token))
    assert listed.get_json() == []


def test_statement_import_refuses_bad_rows(client):
    token, _ = register_user(client, "badrows@example.com")
    group = create_group(client, token)
    for bad in ({"amount_cents": 0}, {"amount_cents": 2**31}, {"code": "SHORT"}):
        assert _import_statement(client, token, group, bad).status_code == 400
    assert _import_statement(client, token, group).status_code == 400


def test_statement_import_requires_treasurer(client):
    token, _ = register_user(client, "stmttreasurer@example.com")
    group = create_group(client, token)
    outsider, _ = register_user(client, "stmtoutsider@example.com")
    assert _import_statement(client, outsider, group, {}).status_code == 403
