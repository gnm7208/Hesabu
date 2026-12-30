from marshmallow import EXCLUDE, Schema, fields, validate

from server.schemas.payout import MAX_CENTS, METHODS


class LoanCreateSchema(Schema):
    class Meta:
        unknown = EXCLUDE

    group_member_id = fields.Str(required=True)
    principal_cents = fields.Int(required=True, validate=validate.Range(min=1, max=MAX_CENTS))
    monthly_rate_bps = fields.Int(load_default=0, validate=validate.Range(min=0, max=10_000))
    term_months = fields.Int(required=True, validate=validate.Range(min=1, max=120))
    issued_on = fields.Date(required=True)
    note = fields.Str(load_default=None, allow_none=True, validate=validate.Length(max=255))


class RepaymentCreateSchema(Schema):
    class Meta:
        unknown = EXCLUDE

    amount_cents = fields.Int(required=True, validate=validate.Range(min=1, max=MAX_CENTS))
    paid_on = fields.Date(required=True)
    method = fields.Str(load_default="cash", validate=validate.OneOf(METHODS))
    mpesa_code = fields.Str(
        load_default=None, allow_none=True, validate=validate.Length(min=1, max=20)
    )


class RepaymentSchema(Schema):
    id = fields.Str()
    amount_cents = fields.Int()
    paid_on = fields.Date()
    method = fields.Str()
    mpesa_code = fields.Str(allow_none=True)


class LoanSchema(Schema):
    id = fields.Str()
    group_id = fields.Str()
    group_member_id = fields.Str()
    principal_cents = fields.Int()
    monthly_rate_bps = fields.Int()
    term_months = fields.Int()
    issued_on = fields.Date()
    note = fields.Str(allow_none=True)
    repayments = fields.List(fields.Nested(RepaymentSchema))
    # Worked out by loan_service.position.
    interest_cents = fields.Int()
    total_cents = fields.Int()
    paid_cents = fields.Int()
    balance_cents = fields.Int()
    overdue_cents = fields.Int()
    next_due_on = fields.Date(allow_none=True)
