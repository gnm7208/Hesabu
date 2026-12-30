import uuid
from datetime import datetime

from server.extensions import db


class Loan(db.Model):
    """Money the chama lent one of its members. The balance is computed, never stored."""

    __tablename__ = "loans"

    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    group_id = db.Column(db.String(36), db.ForeignKey("groups.id"), nullable=False, index=True)
    group_member_id = db.Column(
        db.String(36), db.ForeignKey("group_members.id"), nullable=False, index=True
    )
    principal_cents = db.Column(db.Integer, nullable=False)
    # Hundredths of a percent a month, on the original amount: 1000 is 10% a month.
    # An integer for the same reason money is.
    monthly_rate_bps = db.Column(db.Integer, nullable=False, default=0)
    term_months = db.Column(db.Integer, nullable=False)
    issued_on = db.Column(db.Date, nullable=False)
    note = db.Column(db.String(255), nullable=True)
    recorded_by = db.Column(db.String(36), db.ForeignKey("users.id"), nullable=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)

    group = db.relationship("Group", back_populates="loans")
    member = db.relationship("GroupMember")
    repayments = db.relationship(
        "LoanRepayment",
        back_populates="loan",
        cascade="all, delete-orphan",
        order_by="LoanRepayment.paid_on",
    )


class LoanRepayment(db.Model):
    __tablename__ = "loan_repayments"

    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    loan_id = db.Column(db.String(36), db.ForeignKey("loans.id"), nullable=False, index=True)
    amount_cents = db.Column(db.Integer, nullable=False)
    paid_on = db.Column(db.Date, nullable=False)
    method = db.Column(db.String(20), nullable=False, default="cash")
    mpesa_code = db.Column(db.String(20), nullable=True, unique=True)
    recorded_by = db.Column(db.String(36), db.ForeignKey("users.id"), nullable=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)

    loan = db.relationship("Loan", back_populates="repayments")
