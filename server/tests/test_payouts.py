from datetime import date, timedelta

from server.tests.helpers import add_member, auth_headers, create_group, register_user


def _group(client, frequency="monthly"):
    token, _ = register_user(client, "round@example.com", full_name="Ann Treasurer")
    group = create_group(client, token, amount_cents=100000, frequency=frequency)
    members = [
        add_member(client, token, group["id"], name, f"072200000{i}")["id"]
        for i, name in enumerate(["Grace", "Peter", "Faith"], start=1)
    ]
    return token, f"/api/v1/groups/{group['id']}/payouts", members


def _start(client, token, url, member_ids, start_on="2027-01-31"):
    return client.post(
        f"{url}/round",
        headers=auth_headers(token),
        json={"member_ids": member_ids, "start_on": start_on, "amount_cents": 300000},
    )


def test_round_gives_each_member_a_turn_a_month_apart(client):
    token, url, members = _group(client)
    resp = _start(client, token, url, members)
    assert resp.status_code == 201
    rows = client.get(url, headers=auth_headers(token)).get_json()
    assert [r["group_member_id"] for r in rows] == members
    # The 31st falls back to the end of February, then returns.
    assert [r["due_on"] for r in rows] == ["2027-01-31", "2027-02-28", "2027-03-31"]
    assert all(r["paid_on"] is None for r in rows)


def test_weekly_round(client):
    token, url, members = _group(client, "weekly")
    rows = _start(client, token, url, members, "2027-01-04").get_json()
    assert [r["due_on"] for r in rows] == ["2027-01-04", "2027-01-11", "2027-01-18"]


def test_round_refuses_repeats_strangers_and_a_second_round(client):
    token, url, members = _group(client)
    assert _start(client, token, url, [members[0], members[0]]).status_code == 400
    assert _start(client, token, url, ["someone-else"]).status_code == 400
    assert _start(client, token, url, []).status_code == 400
    assert _start(client, token, url, members).status_code == 201
    assert _start(client, token, url, members).status_code == 409


def test_mark_paid_undo_and_cancel_the_rest(client):
    token, url, members = _group(client)
    first = _start(client, token, url, members).get_json()[0]["id"]
    today = date.today().isoformat()
    paid = client.patch(
        f"{url}/{first}",
        headers=auth_headers(token),
        json={"paid_on": today, "method": "mpesa", "mpesa_code": "TCO7A1B2C3"},
    ).get_json()
    assert (paid["paid_on"], paid["method"]) == (today, "mpesa")

    undone = client.patch(f"{url}/{first}", headers=auth_headers(token), json={"paid_on": None})
    assert undone.get_json()["mpesa_code"] is None

    client.patch(f"{url}/{first}", headers=auth_headers(token), json={"paid_on": today})
    resp = client.delete(f"{url}/waiting", headers=auth_headers(token))
    assert resp.get_json() == {"cancelled": 2}
    assert [r["id"] for r in client.get(url, headers=auth_headers(token)).get_json()] == [first]


def test_cannot_mark_paid_in_the_future(client):
    token, url, members = _group(client)
    first = _start(client, token, url, members).get_json()[0]["id"]
    later = (date.today() + timedelta(days=2)).isoformat()
    resp = client.patch(f"{url}/{first}", headers=auth_headers(token), json={"paid_on": later})
    assert resp.status_code == 400


def test_swapping_turns_keeps_the_dates(client):
    token, url, members = _group(client)
    ids = [r["id"] for r in _start(client, token, url, members).get_json()]
    resp = client.put(
        f"{url}/order", headers=auth_headers(token), json={"payout_ids": [ids[1], ids[0], ids[2]]}
    )
    rows = resp.get_json()
    assert [r["group_member_id"] for r in rows] == [members[1], members[0], members[2]]
    assert [r["due_on"] for r in rows] == ["2027-01-31", "2027-02-28", "2027-03-31"]
    stale = client.put(f"{url}/order", headers=auth_headers(token), json={"payout_ids": ids[:2]})
    assert stale.status_code == 409


def test_outsiders_cannot_see_or_change_payouts(client):
    token, url, members = _group(client)
    _start(client, token, url, members)
    other, _ = register_user(client, "outsider@example.com")
    assert client.get(url, headers=auth_headers(other)).status_code == 403
    assert _start(client, other, url, members).status_code == 403
    assert client.delete(f"{url}/waiting", headers=auth_headers(other)).status_code == 403
