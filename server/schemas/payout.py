from marshmallow import EXCLUDE, Schema, fields, validate

METHODS = ["mpesa", "cash", "bank", "other"]
# The columns are 32-bit integers.
MAX_CENTS = 2_000_000_000


class RoundCreateSchema(Schema):
    class Meta:
        unknown = EXCLUDE

    member_ids = fields.List(fields.Str(), required=True, validate=validate.Length(min=1, max=200))
    start_on = fields.Date(required=True)
    amount_cents = fields.Int(required=True, validate=validate.Range(min=1, max=MAX_CENTS))


class RoundOrderSchema(Schema):
    class Meta:
        unknown = EXCLUDE

    payout_ids = fields.List(fields.Str(), required=True, validate=validate.Length(min=1, max=200))


class PayoutPaySchema(Schema):
    class Meta:
        unknown = EXCLUDE

    # Null undoes a payout that was marked by mistake.
    paid_on = fields.Date(required=True, allow_none=True)
    amount_cents = fields.Int(validate=validate.Range(min=1, max=MAX_CENTS))
    method = fields.Str(load_default="cash", validate=validate.OneOf(METHODS))
    mpesa_code = fields.Str(
        load_default=None, allow_none=True, validate=validate.Length(min=1, max=20)
    )


class PayoutSchema(Schema):
    id = fields.Str()
    group_id = fields.Str()
    group_member_id = fields.Str()
    amount_cents = fields.Int()
    due_on = fields.Date()
    paid_on = fields.Date(allow_none=True)
    method = fields.Str(allow_none=True)
    mpesa_code = fields.Str(allow_none=True)
