from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required

from server.schemas.loan import LoanSchema
from server.services.loan_service import LoanService
from server.utils.auth import get_current_user, group_member_required, treasurer_required

# Errors are answered by the handlers in utils/errors.py, so these routes need no try blocks.
bp = Blueprint("loans", __name__)


@bp.get("/groups/<group_id>/loans")
@jwt_required()
@group_member_required
def list_loans(group_id):
    return jsonify(LoanSchema(many=True).dump(LoanService.list_for_group(group_id)))


@bp.post("/groups/<group_id>/loans")
@jwt_required()
@treasurer_required
def create_loan(group_id):
    loan = LoanService.create(group_id, get_current_user().id, request.get_json() or {})
    return jsonify(LoanSchema().dump(loan)), 201


@bp.delete("/groups/<group_id>/loans/<loan_id>")
@jwt_required()
@treasurer_required
def delete_loan(group_id, loan_id):
    LoanService.delete(group_id, loan_id)
    return jsonify({"message": "Loan deleted"})


@bp.post("/groups/<group_id>/loans/<loan_id>/repayments")
@jwt_required()
@treasurer_required
def add_repayment(group_id, loan_id):
    loan = LoanService.repay(group_id, loan_id, get_current_user().id, request.get_json() or {})
    return jsonify(LoanSchema().dump(loan)), 201


@bp.delete("/groups/<group_id>/loans/<loan_id>/repayments/<repayment_id>")
@jwt_required()
@treasurer_required
def delete_repayment(group_id, loan_id, repayment_id):
    loan = LoanService.remove_repayment(group_id, loan_id, repayment_id)
    return jsonify(LoanSchema().dump(loan))
