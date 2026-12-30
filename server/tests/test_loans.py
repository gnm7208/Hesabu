from datetime import date, timedelta
from types import SimpleNamespace

import pytest

from server.services.loan_service import position
from server.tests.helpers import add_member, auth_headers, create_group, register_user


def _loan(paid=(), **change):
    fields = {
        "principal_cents": 1_000_000,
        "monthly_rate_bps": 1000,
        "term_months": 3,
        "issued_on": date(2026, 1, 31),
    }
    repayments = [SimpleNamespace(amount_cents=amount) for amount in paid]
    return SimpleNamespace(**{**fields, **change}, repayments=repayments)


def test_interest_is_simple_and_monthly():
    result = position(_loan(), date(2026, 1, 31))
    assert result["interest_cents"] == 300_000
    assert result["total_cents"] == 1_300_000
    assert result["overdue_cents"] == 0
    assert result["next_due_on"] == date(2026, 2, 28)


@pytest.mark.parametrize(
    ("today", "paid", "overdue", "next_due"),
    [
        (date(2026, 2, 28), [], 0, date(2026, 2, 28)),
        (date(2026, 3, 1), [], 433_333, date(2026, 3, 31)),
        (date(2026, 3, 1), [500_000], 0, date(2026, 3, 31)),
        # Two parts paid early, so the next one is the last.
        (date(2026, 2, 10), [866_666], 0, date(2026, 4, 30)),
        (date(2026, 6, 1), [1_000_000], 300_000, None),
        (date(2026, 6, 1), [1_300_000], 0, None),
    ],
)
def test_overdue_and_next_date(today, paid, overdue, next_due):
    result = position(_loan(paid), today)
    assert (result["overdue_cents"], result["next_due_on"]) == (overdue, next_due)


def test_interest_rounds_to_the_nearest_cent():
    small = _loan(principal_cents=333, monthly_rate_bps=150, term_months=1)
    assert position(small, date(2026, 2, 1))["interest_cents"] == 5


@pytest.fixture
def book(client):
    token, _ = register_user(client, "lender@example.com")
    group = create_group(client, token)
    member = add_member(client, token, group["id"], "Grace", "0722000001")
    return token, f"/api/v1/groups/{group['id']}/loans", member["id"]


def _create(client, book, **change):
    token, url, member_id = book
    return client.post(
        url,
        headers=auth_headers(token),
        json={
            "group_member_id": member_id,
            "principal_cents": 100000,
            "monthly_rate_bps": 1000,
            "term_months": 2,
            "issued_on": (date.today() - timedelta(days=10)).isoformat(),
            **change,
        },
    )


def _repay(client, book, loan_id, amount, paid_on=None, **more):
    token, url, _ = book
    return client.post(
        f"{url}/{loan_id}/repayments",
        headers=auth_headers(token),
        json={"amount_cents": amount, "paid_on": paid_on or date.today().isoformat(), **more},
    )


def test_lend_repay_and_undo(client, book):
    token, url, _ = book
    created = _create(client, book)
    assert created.status_code == 201
    loan = created.get_json()
    assert (loan["total_cents"], loan["balance_cents"]) == (120000, 120000)

    loan = _repay(client, book, loan["id"], 120000).get_json()
    assert (loan["balance_cents"], loan["next_due_on"]) == (0, None)
    refused = client.delete(f"{url}/{loan['id']}", headers=auth_headers(token))
    assert refused.status_code == 409

    repayment = loan["repayments"][0]["id"]
    undone = client.delete(
        f"{url}/{loan['id']}/repayments/{repayment}", headers=auth_headers(token)
    )
    assert undone.get_json()["balance_cents"] == 120000
    assert client.delete(f"{url}/{loan['id']}", headers=auth_headers(token)).status_code == 200
    assert client.get(url, headers=auth_headers(token)).get_json() == []


def test_bad_loans_say_what_is_wrong(client, book):
    resp = _create(client, book, principal_cents=0)
    assert resp.status_code == 400
    assert "principal_cents" in resp.get_json()["error"]
    # Two days, because Kenya's tomorrow can already have begun on a UTC machine's today.
    later = (date.today() + timedelta(days=2)).isoformat()
    assert _create(client, book, issued_on=later).status_code == 400
    assert _create(client, book, group_member_id="nobody").status_code == 404


def test_bad_repayments_are_refused(client, book):
    loan_id = _create(client, book).get_json()["id"]
    assert _repay(client, book, loan_id, 120001).status_code == 400
    assert _repay(client, book, loan_id, 100, "2020-01-01").status_code == 400
    assert _repay(client, book, loan_id, 100, mpesa_code="TCO7A1B2C3").status_code == 201
    assert _repay(client, book, loan_id, 100, mpesa_code="TCO7A1B2C3").status_code == 409


def test_outsiders_cannot_see_or_change_loans(client, book):
    _, url, member_id = book
    loan_id = _create(client, book).get_json()["id"]
    other, _ = register_user(client, "outsider@example.com")
    assert client.get(url, headers=auth_headers(other)).status_code == 403
    assert _create(client, (other, url, member_id)).status_code == 403
    assert _repay(client, (other, url, member_id), loan_id, 1).status_code == 403


def test_deleting_the_account_removes_its_loans_and_payouts(client, app, book):
    from server.models import Loan, LoanRepayment, Payout

    token, url, member_id = book
    _repay(client, book, _create(client, book).get_json()["id"], 100)
    client.post(
        url.replace("/loans", "/payouts/round"),
        headers=auth_headers(token),
        json={"member_ids": [member_id], "start_on": "2027-01-01", "amount_cents": 100},
    )
    resp = client.delete(
        "/api/v1/auth/me", headers=auth_headers(token), json={"password": "password123"}
    )
    assert resp.status_code == 200
    with app.app_context():
        assert [model.query.count() for model in (Loan, LoanRepayment, Payout)] == [0, 0, 0]
