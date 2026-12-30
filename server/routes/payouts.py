from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required

from server.schemas.payout import PayoutSchema
from server.services.payout_service import PayoutService
from server.utils.auth import get_current_user, group_member_required, treasurer_required

# Errors are answered by the handlers in utils/errors.py, so these routes need no try blocks.
bp = Blueprint("payouts", __name__)


@bp.get("/groups/<group_id>/payouts")
@jwt_required()
@group_member_required
def list_payouts(group_id):
    return jsonify(PayoutSchema(many=True).dump(PayoutService.list_for_group(group_id)))


@bp.post("/groups/<group_id>/payouts/round")
@jwt_required()
@treasurer_required
def start_round(group_id):
    payouts = PayoutService.start_round(group_id, request.get_json() or {})
    return jsonify(PayoutSchema(many=True).dump(payouts)), 201


@bp.put("/groups/<group_id>/payouts/order")
@jwt_required()
@treasurer_required
def reorder_payouts(group_id):
    payouts = PayoutService.reorder(group_id, request.get_json() or {})
    return jsonify(PayoutSchema(many=True).dump(payouts))


@bp.patch("/groups/<group_id>/payouts/<payout_id>")
@jwt_required()
@treasurer_required
def mark_payout(group_id, payout_id):
    payout = PayoutService.mark(
        group_id, payout_id, get_current_user().id, request.get_json() or {}
    )
    return jsonify(PayoutSchema().dump(payout))


@bp.delete("/groups/<group_id>/payouts/waiting")
@jwt_required()
@treasurer_required
def cancel_round(group_id):
    return jsonify({"cancelled": PayoutService.cancel_waiting(group_id)})
