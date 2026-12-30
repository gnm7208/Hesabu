import uuid
from datetime import datetime

from server.extensions import db


class Payout(db.Model):
    """One turn in the merry-go-round: who receives the pot, how much, and when."""

    __tablename__ = "payouts"

    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    group_id = db.Column(db.String(36), db.ForeignKey("groups.id"), nullable=False, index=True)
    group_member_id = db.Column(
        db.String(36), db.ForeignKey("group_members.id"), nullable=False, index=True
    )
    amount_cents = db.Column(db.Integer, nullable=False)
    due_on = db.Column(db.Date, nullable=False)
    # Empty until the money has been handed over; there is no separate status column
    # to fall out of step with it.
    paid_on = db.Column(db.Date, nullable=True)
    method = db.Column(db.String(20), nullable=True)
    mpesa_code = db.Column(db.String(20), nullable=True)
    recorded_by = db.Column(db.String(36), db.ForeignKey("users.id"), nullable=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)

    group = db.relationship("Group", back_populates="payouts")
    member = db.relationship("GroupMember")
