from datetime import datetime

from server.extensions import db
from server.models import Contribution, Group, GroupMember
from server.schemas.contribution import (
    ContributionCreateSchema,
    ContributionResolveSchema,
    StatementImportSchema,
)
from server.services.mpesa_parser import parse_mpesa_text
from server.utils.errors import APIError, NotFoundError
from server.utils.phone import normalize_phone, split_masked_phone
from server.utils.schedule import periods_elapsed


def _find_member(row, members):
    """The one member this payment came from, or None if that is not certain.

    A full number is proof on its own. A partly hidden one is not: a stranger can share
    the visible digits, so a name must agree too, and only one member may fit. A statement
    row may show no usable number at all, and then nobody is matched.
    """
    if row["phone"]:
        return next((m for m in members if m.phone == row["phone"]), None)
    if not row["phone_parts"]:
        return None

    lead, tail = row["phone_parts"]
    sender_names = set(row["sender_name"].lower().split())
    candidates = [
        m
        for m in members
        if m.phone
        and m.phone.startswith(lead)
        and m.phone.endswith(tail)
        and sender_names & set(m.full_name.lower().split())
    ]
    return candidates[0] if len(candidates) == 1 else None


class ContributionService:
    @staticmethod
    def create_manual(group_id, recorded_by, data):
        schema = ContributionCreateSchema()
        validated = schema.load(data)
        member = (
            db.session.query(GroupMember)
            .filter_by(id=validated["group_member_id"], group_id=group_id)
            .first()
        )
        if not member:
            raise NotFoundError("Member not found in this group")

        contribution = Contribution(
            group_id=group_id,
            group_member_id=member.id,
            amount_cents=validated["amount_cents"],
            method=validated["method"],
            mpesa_code=validated.get("mpesa_code"),
            contributed_at=validated["contributed_at"],
            match_confidence="manual",
            recorded_by=recorded_by,
        )
        db.session.add(contribution)
        db.session.commit()
        return contribution

    @staticmethod
    def list_for_group(group_id, group_member_id=None, match_confidence=None):
        query = db.session.query(Contribution).filter_by(group_id=group_id)
        if group_member_id:
            query = query.filter_by(group_member_id=group_member_id)
        if match_confidence:
            query = query.filter_by(match_confidence=match_confidence)
        return query.order_by(Contribution.contributed_at.desc()).all()

    @staticmethod
    def import_from_text(group_id, recorded_by, raw_text):
        parsed, unparsed = parse_mpesa_text(raw_text)
        created, duplicates = ContributionService._save_new(group_id, recorded_by, parsed)
        return {"imported": created, "duplicates": duplicates, "unparsed": unparsed}

    @staticmethod
    def import_from_statement(group_id, recorded_by, data):
        """Payments the treasurer ticked from an M-PESA statement.

        The browser reads the file, because a statement also lists the treasurer's own
        private spending. Only the ticked rows reach this server.
        """
        validated = StatementImportSchema().load(data)
        rows = [
            {
                "code": row["code"].upper(),
                "amount_cents": row["amount_cents"],
                "sender_name": row["sender_name"],
                "phone": normalize_phone(row["phone"]) if "*" not in row["phone"] else None,
                "phone_parts": split_masked_phone(row["phone"]),
                "contributed_at": row["contributed_at"],
                "raw_text": row["details"],
                "group_member_id": row["group_member_id"],
            }
            for row in validated["payments"]
        ]
        created, duplicates = ContributionService._save_new(group_id, recorded_by, rows)
        return {"imported": created, "duplicates": duplicates, "unparsed": []}

    @staticmethod
    def _save_new(group_id, recorded_by, rows):
        """Save the rows whose M-PESA code is not in the ledger yet."""
        members = db.session.query(GroupMember).filter_by(group_id=group_id, status="active").all()
        members_by_id = {member.id: member for member in members}
        seen_codes = {
            code
            for (code,) in db.session.query(Contribution.mpesa_code).filter(
                Contribution.mpesa_code.in_([row["code"] for row in rows])
            )
        }

        created = []
        duplicates = []
        for row in rows:
            if row["code"] in seen_codes:
                duplicates.append(row)
                continue
            seen_codes.add(row["code"])

            member = _find_member(row, members)
            confidence = "auto" if member else "unmatched"
            if "group_member_id" in row:
                # A treasurer reviewed this one, so their choice stands, even "not yet".
                chosen = members_by_id.get(row["group_member_id"])
                if row["group_member_id"] and not chosen:
                    raise NotFoundError("Member not found in this group")
                if chosen is not member:
                    member = chosen
                    confidence = "resolved" if chosen else "unmatched"

            contribution = Contribution(
                group_id=group_id,
                group_member_id=member.id if member else None,
                amount_cents=row["amount_cents"],
                method="mpesa",
                mpesa_code=row["code"],
                contributed_at=row["contributed_at"],
                raw_text=row["raw_text"],
                match_confidence=confidence,
                recorded_by=recorded_by,
            )
            db.session.add(contribution)
            created.append(contribution)

        db.session.commit()
        return created, duplicates

    @staticmethod
    def resolve(group_id, contribution_id, data):
        schema = ContributionResolveSchema()
        validated = schema.load(data)

        contribution = (
            db.session.query(Contribution).filter_by(id=contribution_id, group_id=group_id).first()
        )
        if not contribution:
            raise NotFoundError("Contribution not found")
        if contribution.match_confidence != "unmatched":
            raise APIError("Only unmatched contributions can be resolved", status_code=400)

        member = (
            db.session.query(GroupMember)
            .filter_by(id=validated["group_member_id"], group_id=group_id)
            .first()
        )
        if not member:
            raise NotFoundError("Member not found in this group")

        contribution.group_member_id = member.id
        # "resolved" (not "auto"/"manual") — a human confirmed a match the parser
        # couldn't make on its own, distinct from both an automatic phone match and
        # a fully hand-entered contribution.
        contribution.match_confidence = "resolved"
        db.session.commit()
        return contribution

    @staticmethod
    def compute_arrears(group_id):
        group = db.session.query(Group).filter_by(id=group_id).first()
        if not group:
            raise NotFoundError("Group not found")

        members = db.session.query(GroupMember).filter_by(group_id=group_id, status="active").all()
        now = datetime.utcnow()

        results = []
        for member in members:
            paid_cents = (
                db.session.query(db.func.coalesce(db.func.sum(Contribution.amount_cents), 0))
                .filter_by(group_id=group_id, group_member_id=member.id)
                .scalar()
            )
            periods = periods_elapsed(member.joined_at, now, group.contribution_frequency)
            expected_cents = periods * group.contribution_amount_cents
            arrears_cents = max(0, expected_cents - paid_cents)
            results.append(
                {
                    "group_member_id": member.id,
                    "full_name": member.full_name,
                    "phone": member.phone,
                    "expected_cents": expected_cents,
                    "paid_cents": paid_cents,
                    "arrears_cents": arrears_cents,
                }
            )

        results.sort(key=lambda r: r["arrears_cents"], reverse=True)
        return results
