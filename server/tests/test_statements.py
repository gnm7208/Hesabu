from server.tests.helpers import add_member, auth_headers, create_group, register_user
from server.utils.schedule import today_in_kenya


def test_generate_statement_summarizes_period(client):
    token, _ = register_user(client, "statement@example.com")
    group = create_group(client, token, amount_cents=200000, frequency="monthly")
    member = add_member(client, token, group["id"], full_name="Grace Wanjiru", phone="0722111222")

    # The auto-created treasurer membership is also an active member expected to
    # contribute, so pay for both to exercise a clean (no-arrears) statement.
    members = client.get(
        f"/api/v1/groups/{group['id']}/members", headers=auth_headers(token)
    ).get_json()
    for m in members:
        client.post(
            f"/api/v1/groups/{group['id']}/contributions",
            headers=auth_headers(token),
            json={
                "group_member_id": m["id"],
                "amount_cents": 200000,
                "method": "cash",
                "contributed_at": "2026-08-15T09:00:00",
            },
        )

    resp = client.post(
        f"/api/v1/groups/{group['id']}/statements",
        headers=auth_headers(token),
        json={"period_start": "2026-08-01", "period_end": "2026-08-31"},
    )
    assert resp.status_code == 201
    data = resp.get_json()
    assert data["summary"]["total_collected_cents"] == 400000
    paid_for_grace = next(
        p for p in data["summary"]["per_member"] if p["group_member_id"] == member["id"]
    )
    assert paid_for_grace["paid_cents"] == 200000
    assert data["summary"]["arrears"] == []


def test_generate_statement_requires_treasurer(client):
    token_owner, _ = register_user(client, "owner5@example.com")
    token_other, _ = register_user(client, "other5@example.com")
    group = create_group(client, token_owner)
    resp = client.post(
        f"/api/v1/groups/{group['id']}/statements",
        headers=auth_headers(token_other),
        json={"period_start": "2026-08-01", "period_end": "2026-08-31"},
    )
    assert resp.status_code == 403


def test_list_and_get_statement(client):
    token, _ = register_user(client, "listing@example.com")
    group = create_group(client, token)
    created = client.post(
        f"/api/v1/groups/{group['id']}/statements",
        headers=auth_headers(token),
        json={"period_start": "2026-08-01", "period_end": "2026-08-31"},
    ).get_json()

    list_resp = client.get(f"/api/v1/groups/{group['id']}/statements", headers=auth_headers(token))
    assert len(list_resp.get_json()) == 1

    get_resp = client.get(
        f"/api/v1/groups/{group['id']}/statements/{created['id']}", headers=auth_headers(token)
    )
    assert get_resp.status_code == 200
    assert get_resp.get_json()["id"] == created["id"]


def test_get_statement_not_found(client):
    token, _ = register_user(client, "notfoundstatement@example.com")
    group = create_group(client, token)
    resp = client.get(
        f"/api/v1/groups/{group['id']}/statements/does-not-exist", headers=auth_headers(token)
    )
    assert resp.status_code == 404


def test_statement_follows_the_kitty_from_start_to_end(client):
    token, _ = register_user(client, "kitty@example.com")
    group = create_group(client, token)
    base = f"/api/v1/groups/{group['id']}"
    headers = auth_headers(token)
    grace = add_member(client, token, group["id"], full_name="Grace Wanjiru", phone="0722111222")

    def post(path, **data):
        resp = client.post(f"{base}/{path}", headers=headers, json=data)
        assert resp.status_code == 201, resp.get_json()
        return resp.get_json()

    def pay_in(amount, when):
        post(
            "contributions",
            group_member_id=grace["id"],
            amount_cents=amount,
            contributed_at=f"{when}T09:00:00",
        )

    pay_in(500000, "2026-07-31")
    pay_in(200000, "2026-08-01")
    pay_in(100000, "2026-08-31")
    pay_in(900000, "2026-09-01")
    loan = post(
        "loans",
        group_member_id=grace["id"],
        principal_cents=300000,
        monthly_rate_bps=1000,
        term_months=2,
        issued_on="2026-07-10",
    )
    post(f"loans/{loan['id']}/repayments", amount_cents=50000, paid_on="2026-08-10", method="cash")
    turn = post(
        "payouts/round", member_ids=[grace["id"]], amount_cents=80000, start_on="2026-08-20"
    )[0]
    paid = client.patch(
        f"{base}/payouts/{turn['id']}",
        headers=headers,
        json={"paid_on": "2026-08-20", "method": "cash"},
    )
    assert paid.status_code == 200, paid.get_json()

    summary = post("statements", period_start="2026-08-01", period_end="2026-08-31")["summary"]
    assert summary["opening_cents"] == 200000
    assert summary["closing_cents"] == 200000 + 300000 + 50000 - 80000
    assert summary["loans"] == []
    assert summary["payouts"] == [
        {"full_name": "Grace Wanjiru", "amount_cents": 80000, "date": "2026-08-20"}
    ]
    assert summary["repayments"][0]["amount_cents"] == 50000

    july = post("statements", period_start="2026-07-01", period_end="2026-07-31")["summary"]
    assert july["opening_cents"] == 0
    assert july["closing_cents"] == summary["opening_cents"]


def test_statement_leaves_out_other_groups(client):
    token, _ = register_user(client, "twogroups@example.com")
    group = create_group(client, token)
    other = create_group(client, token, name="Other")
    member = add_member(client, token, other["id"], phone="0722111222")
    client.post(
        f"/api/v1/groups/{other['id']}/loans",
        headers=auth_headers(token),
        json={
            "group_member_id": member["id"],
            "principal_cents": 300000,
            "monthly_rate_bps": 0,
            "term_months": 1,
            "issued_on": "2026-08-10",
        },
    )
    summary = client.post(
        f"/api/v1/groups/{group['id']}/statements",
        headers=auth_headers(token),
        json={"period_start": "2026-08-01", "period_end": "2026-08-31"},
    ).get_json()["summary"]
    assert summary["loans"] == []
    assert summary["closing_cents"] == 0


def test_statement_period_must_run_forwards(client):
    token, _ = register_user(client, "backwards@example.com")
    group = create_group(client, token)
    resp = client.post(
        f"/api/v1/groups/{group['id']}/statements",
        headers=auth_headers(token),
        json={"period_start": "2026-08-31", "period_end": "2026-08-01"},
    )
    assert resp.status_code == 400


def test_nobody_owes_for_months_before_they_joined_or_months_to_come(client):
    token, _ = register_user(client, "yearend@example.com")
    group = create_group(client, token, amount_cents=100000, frequency="monthly")
    grace = add_member(client, token, group["id"], full_name="Grace Wanjiru", phone="0722111222")
    year = today_in_kenya().year

    def summary_of(start, end):
        return client.post(
            f"/api/v1/groups/{group['id']}/statements",
            headers=auth_headers(token),
            json={"period_start": start, "period_end": end},
        ).get_json()["summary"]

    # Both joined just now: one month each, though the year has twelve.
    this_year = summary_of(f"{year}-01-01", f"{year}-12-31")
    assert this_year["total_expected_cents"] == 200000
    assert {row["arrears_cents"] for row in this_year["arrears"]} == {100000}

    # An imported payment shows that Grace was there from November.
    client.post(
        f"/api/v1/groups/{group['id']}/contributions",
        headers=auth_headers(token),
        json={
            "group_member_id": grace["id"],
            "amount_cents": 100000,
            "method": "cash",
            "contributed_at": f"{year - 1}-11-20T09:00:00",
        },
    )
    last_year = summary_of(f"{year - 1}-01-01", f"{year - 1}-12-31")
    assert last_year["total_expected_cents"] == 200000
    assert [(r["full_name"], r["arrears_cents"]) for r in last_year["arrears"]] == [
        ("Grace Wanjiru", 100000)
    ]
