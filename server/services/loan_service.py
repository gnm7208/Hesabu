from server.extensions import db
from server.models import GroupMember, Loan, LoanRepayment
from server.schemas.loan import LoanCreateSchema, RepaymentCreateSchema
from server.utils.errors import APIError, NotFoundError
from server.utils.schedule import step_date, today_in_kenya


def position(loan, today):
    """What a loan costs and where it stands today.

    Interest is simple: the monthly rate on the original amount, for every month of the
    term. It is repaid in equal monthly parts, the first one a month after the loan.
    """
    # Halves round up, in integers so the cents never drift.
    interest = (loan.principal_cents * loan.monthly_rate_bps * loan.term_months + 5_000) // 10_000
    total = loan.principal_cents + interest
    paid = sum(r.amount_cents for r in loan.repayments)
    balance = max(0, total - paid)

    due_dates = [step_date(loan.issued_on, n, "monthly") for n in range(1, loan.term_months + 1)]
    due_by_now = sum(1 for due in due_dates if due < today)
    expected = total * due_by_now // loan.term_months
    next_due = next(
        (
            due
            for n, due in enumerate(due_dates, start=1)
            if total * n // loan.term_months > paid and due >= today
        ),
        None,
    )
    return {
        "interest_cents": interest,
        "total_cents": total,
        "paid_cents": paid,
        "balance_cents": balance,
        "overdue_cents": max(0, expected - paid),
        "next_due_on": next_due if balance else None,
    }


class LoanService:
    @staticmethod
    def describe(loan, today=None):
        """The loan with its computed position, ready for LoanSchema."""
        columns = {c.name: getattr(loan, c.name) for c in Loan.__table__.columns}
        return {
            **columns,
            "repayments": loan.repayments,
            **position(loan, today or today_in_kenya()),
        }

    @staticmethod
    def list_for_group(group_id):
        loans = (
            db.session.query(Loan)
            .filter_by(group_id=group_id)
            .options(db.selectinload(Loan.repayments))
            .order_by(Loan.issued_on.desc(), Loan.created_at.desc())
            .all()
        )
        return [LoanService.describe(loan) for loan in loans]

    @staticmethod
    def _get(group_id, loan_id):
        loan = db.session.query(Loan).filter_by(id=loan_id, group_id=group_id).first()
        if not loan:
            raise NotFoundError("Loan not found")
        return loan

    @staticmethod
    def create(group_id, recorded_by, data):
        validated = LoanCreateSchema().load(data)
        member = (
            db.session.query(GroupMember)
            .filter_by(id=validated["group_member_id"], group_id=group_id, status="active")
            .first()
        )
        if not member:
            raise NotFoundError("Member not found in this group")
        if validated["issued_on"] > today_in_kenya():
            raise APIError("A loan cannot start in the future")
        loan = Loan(group_id=group_id, recorded_by=recorded_by, **validated)
        db.session.add(loan)
        db.session.commit()
        return LoanService.describe(loan)

    @staticmethod
    def delete(group_id, loan_id):
        """For a loan entered by mistake. Once money has come back it is part of the books."""
        loan = LoanService._get(group_id, loan_id)
        if loan.repayments:
            raise APIError("Remove the repayments before deleting this loan", status_code=409)
        db.session.delete(loan)
        db.session.commit()

    @staticmethod
    def repay(group_id, loan_id, recorded_by, data):
        validated = RepaymentCreateSchema().load(data)
        loan = LoanService._get(group_id, loan_id)
        paid_on = validated["paid_on"]
        if paid_on > today_in_kenya():
            raise APIError("A repayment cannot be dated in the future")
        if paid_on < loan.issued_on:
            raise APIError("A repayment cannot be dated before the loan")
        if validated["amount_cents"] > position(loan, today_in_kenya())["balance_cents"]:
            raise APIError("That is more than the loan still owes")
        code = validated["mpesa_code"]
        if code and db.session.query(LoanRepayment).filter_by(mpesa_code=code).first():
            raise APIError("A repayment with this M-PESA code already exists", status_code=409)
        loan.repayments.append(LoanRepayment(recorded_by=recorded_by, **validated))
        db.session.commit()
        return LoanService.describe(loan)

    @staticmethod
    def remove_repayment(group_id, loan_id, repayment_id):
        loan = LoanService._get(group_id, loan_id)
        repayment = next((r for r in loan.repayments if r.id == repayment_id), None)
        if not repayment:
            raise NotFoundError("Repayment not found")
        loan.repayments.remove(repayment)
        db.session.commit()
        return LoanService.describe(loan)
