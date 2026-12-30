from server.extensions import db
from server.models import Group, GroupMember, Payout
from server.schemas.payout import PayoutPaySchema, RoundCreateSchema, RoundOrderSchema
from server.utils.errors import APIError, NotFoundError
from server.utils.schedule import step_date, today_in_kenya


class PayoutService:
    @staticmethod
    def list_for_group(group_id):
        return (
            db.session.query(Payout)
            .filter_by(group_id=group_id)
            .order_by(Payout.due_on, Payout.created_at)
            .all()
        )

    @staticmethod
    def _waiting(group_id):
        return (
            db.session.query(Payout)
            .filter_by(group_id=group_id, paid_on=None)
            .order_by(Payout.due_on, Payout.created_at)
            .all()
        )

    @staticmethod
    def start_round(group_id, data):
        """Give every listed member a turn, one contribution period apart."""
        validated = RoundCreateSchema().load(data)
        group = db.session.query(Group).filter_by(id=group_id).first()
        if not group:
            raise NotFoundError("Group not found")
        if PayoutService._waiting(group_id):
            raise APIError(
                "Finish or cancel the current round before starting another", status_code=409
            )

        member_ids = validated["member_ids"]
        active = {
            m.id
            for m in db.session.query(GroupMember).filter_by(group_id=group_id, status="active")
        }
        if len(set(member_ids)) != len(member_ids):
            raise APIError("Each member can have one turn in a round")
        if not set(member_ids) <= active:
            raise APIError("Every turn must belong to an active member of this group")

        payouts = [
            Payout(
                group_id=group_id,
                group_member_id=member_id,
                amount_cents=validated["amount_cents"],
                due_on=step_date(validated["start_on"], index, group.contribution_frequency),
            )
            for index, member_id in enumerate(member_ids)
        ]
        db.session.add_all(payouts)
        db.session.commit()
        return payouts

    @staticmethod
    def reorder(group_id, data):
        """Swap turns. The dates and amounts stay where they are and the members move."""
        wanted = RoundOrderSchema().load(data)["payout_ids"]
        waiting = PayoutService._waiting(group_id)
        by_id = {p.id: p for p in waiting}
        if len(wanted) != len(waiting) or set(wanted) != set(by_id):
            raise APIError(
                "The round has changed since you opened it. Reload and try again", status_code=409
            )
        member_ids = [by_id[payout_id].group_member_id for payout_id in wanted]
        for payout, member_id in zip(waiting, member_ids, strict=True):
            payout.group_member_id = member_id
        db.session.commit()
        return PayoutService.list_for_group(group_id)

    @staticmethod
    def mark(group_id, payout_id, recorded_by, data):
        validated = PayoutPaySchema().load(data)
        payout = db.session.query(Payout).filter_by(id=payout_id, group_id=group_id).first()
        if not payout:
            raise NotFoundError("Payout not found")
        paid_on = validated["paid_on"]
        if paid_on and paid_on > today_in_kenya():
            raise APIError("A payout cannot be marked as paid in the future")
        payout.paid_on = paid_on
        payout.method = validated["method"] if paid_on else None
        payout.mpesa_code = validated["mpesa_code"] if paid_on else None
        payout.recorded_by = recorded_by if paid_on else None
        if "amount_cents" in validated:
            payout.amount_cents = validated["amount_cents"]
        db.session.commit()
        return payout

    @staticmethod
    def cancel_waiting(group_id):
        """Drop the turns nobody has been paid for. Paid ones are history and stay."""
        waiting = PayoutService._waiting(group_id)
        for payout in waiting:
            db.session.delete(payout)
        db.session.commit()
        return len(waiting)
