from datetime import datetime, timedelta

from server.extensions import db
from server.models import (
    Contribution,
    Group,
    GroupMember,
    Loan,
    LoanRepayment,
    Payout,
    Statement,
)
from server.schemas.statement import StatementCreateSchema
from server.utils.errors import APIError, NotFoundError
from server.utils.schedule import periods_elapsed, today_in_kenya


def _money_moved(group_id, start, end):
    """Everything in and out of the kitty in the period, and the kitty at each end of it."""

    def total(column, *where):
        return db.session.query(db.func.coalesce(db.func.sum(column), 0)).filter(*where).scalar()

    in_group = Contribution.group_id == group_id
    start_dt = datetime.combine(start, datetime.min.time())
    before = (
        total(Contribution.amount_cents, in_group, Contribution.contributed_at < start_dt)
        + total(
            LoanRepayment.amount_cents,
            LoanRepayment.loan.has(group_id=group_id),
            LoanRepayment.paid_on < start,
        )
        - total(Loan.principal_cents, Loan.group_id == group_id, Loan.issued_on < start)
        - total(Payout.amount_cents, Payout.group_id == group_id, Payout.paid_on < start)
    )

    def moves(model, day, *where):
        return db.session.query(model).filter(day >= start, day <= end, *where).order_by(day).all()

    def line(member, amount_cents, day):
        return {
            "full_name": member.full_name,
            "amount_cents": amount_cents,
            "date": day.isoformat(),
        }

    payouts = [
        line(p.member, p.amount_cents, p.paid_on)
        for p in moves(Payout, Payout.paid_on, Payout.group_id == group_id)
    ]
    loans = [
        line(loan.member, loan.principal_cents, loan.issued_on)
        for loan in moves(Loan, Loan.issued_on, Loan.group_id == group_id)
    ]
    repayments = [
        line(r.loan.member, r.amount_cents, r.paid_on)
        for r in moves(
            LoanRepayment, LoanRepayment.paid_on, LoanRepayment.loan.has(group_id=group_id)
        )
    ]
    return before, payouts, loans, repayments


class StatementService:
    @staticmethod
    def generate(group_id, generated_by, data):
        schema = StatementCreateSchema()
        validated = schema.load(data)
        group = db.session.query(Group).filter_by(id=group_id).first()
        if not group:
            raise NotFoundError("Group not found")

        period_start = validated["period_start"]
        period_end = validated["period_end"]
        if period_end < period_start:
            raise APIError("The period must end after it starts")
        period_start_dt = datetime.combine(period_start, datetime.min.time())
        period_end_dt = datetime.combine(period_end, datetime.max.time())

        contributions = (
            db.session.query(Contribution)
            .filter(
                Contribution.group_id == group_id,
                Contribution.contributed_at >= period_start_dt,
                Contribution.contributed_at <= period_end_dt,
            )
            .all()
        )
        members = db.session.query(GroupMember).filter_by(group_id=group_id, status="active").all()

        paid_by_member = {}
        unmatched_cents = 0
        for c in contributions:
            if c.group_member_id:
                paid_by_member[c.group_member_id] = (
                    paid_by_member.get(c.group_member_id, 0) + c.amount_cents
                )
            else:
                unmatched_cents += c.amount_cents

        # Nobody owes for months before they joined, or for months still to come. Someone
        # whose older payments were imported has been a member since the first of them.
        first_paid = dict(
            db.session.query(Contribution.group_member_id, db.func.min(Contribution.contributed_at))
            .filter(Contribution.group_id == group_id)
            .group_by(Contribution.group_member_id)
            .all()
        )
        until = min(period_end_dt, datetime.combine(today_in_kenya(), datetime.max.time()))

        def expected_from(member):
            # Joining is stamped in UTC, payments in Kenyan time.
            joined = member.joined_at + timedelta(hours=3)
            since = min(joined, first_paid.get(member.id, joined))
            periods = periods_elapsed(
                max(period_start_dt, since), until, group.contribution_frequency
            )
            return periods * group.contribution_amount_cents

        total_expected_cents = 0
        per_member = []
        arrears = []
        for member in members:
            paid = paid_by_member.get(member.id, 0)
            per_member.append(
                {
                    "group_member_id": member.id,
                    "full_name": member.full_name,
                    "phone": member.phone,
                    "paid_cents": paid,
                }
            )
            expected = expected_from(member)
            total_expected_cents += expected
            member_arrears = max(0, expected - paid)
            if member_arrears > 0:
                arrears.append(
                    {
                        "group_member_id": member.id,
                        "full_name": member.full_name,
                        "arrears_cents": member_arrears,
                    }
                )

        total_collected_cents = sum(c.amount_cents for c in contributions)
        opening, payouts, loans, repayments = _money_moved(group_id, period_start, period_end)

        def add_up(lines):
            return sum(line["amount_cents"] for line in lines)

        summary = {
            "period_start": period_start.isoformat(),
            "period_end": period_end.isoformat(),
            "total_collected_cents": total_collected_cents,
            "total_expected_cents": total_expected_cents,
            "unmatched_cents": unmatched_cents,
            "per_member": per_member,
            "arrears": arrears,
            "payouts": payouts,
            "loans": loans,
            "repayments": repayments,
            "opening_cents": opening,
            "closing_cents": opening
            + total_collected_cents
            + add_up(repayments)
            - add_up(payouts)
            - add_up(loans),
        }

        statement = Statement(
            group_id=group_id,
            period_start=period_start,
            period_end=period_end,
            generated_by=generated_by,
            summary=summary,
            status=validated["status"],
        )
        db.session.add(statement)
        db.session.commit()
        return statement

    @staticmethod
    def list_for_group(group_id):
        return (
            db.session.query(Statement)
            .filter_by(group_id=group_id)
            .order_by(Statement.generated_at.desc())
            .all()
        )

    @staticmethod
    def get(group_id, statement_id):
        statement = (
            db.session.query(Statement).filter_by(id=statement_id, group_id=group_id).first()
        )
        if not statement:
            raise NotFoundError("Statement not found")
        return statement
