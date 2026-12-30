"""add payouts and loans

Revision ID: c7d2e8f4a1b6
Revises: b1f4c7d9e2a3
Create Date: 2026-12-31

New tables only, so existing groups and their books are untouched.
"""

import sqlalchemy as sa
from alembic import op

revision = "c7d2e8f4a1b6"
down_revision = "b1f4c7d9e2a3"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "payouts",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("group_id", sa.String(36), sa.ForeignKey("groups.id"), nullable=False),
        sa.Column(
            "group_member_id", sa.String(36), sa.ForeignKey("group_members.id"), nullable=False
        ),
        sa.Column("amount_cents", sa.Integer(), nullable=False),
        sa.Column("due_on", sa.Date(), nullable=False),
        sa.Column("paid_on", sa.Date(), nullable=True),
        sa.Column("method", sa.String(20), nullable=True),
        sa.Column("mpesa_code", sa.String(20), nullable=True),
        sa.Column("recorded_by", sa.String(36), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_payouts_group_id", "payouts", ["group_id"])
    op.create_index("ix_payouts_group_member_id", "payouts", ["group_member_id"])

    op.create_table(
        "loans",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("group_id", sa.String(36), sa.ForeignKey("groups.id"), nullable=False),
        sa.Column(
            "group_member_id", sa.String(36), sa.ForeignKey("group_members.id"), nullable=False
        ),
        sa.Column("principal_cents", sa.Integer(), nullable=False),
        sa.Column("monthly_rate_bps", sa.Integer(), nullable=False),
        sa.Column("term_months", sa.Integer(), nullable=False),
        sa.Column("issued_on", sa.Date(), nullable=False),
        sa.Column("note", sa.String(255), nullable=True),
        sa.Column("recorded_by", sa.String(36), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_loans_group_id", "loans", ["group_id"])
    op.create_index("ix_loans_group_member_id", "loans", ["group_member_id"])

    op.create_table(
        "loan_repayments",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("loan_id", sa.String(36), sa.ForeignKey("loans.id"), nullable=False),
        sa.Column("amount_cents", sa.Integer(), nullable=False),
        sa.Column("paid_on", sa.Date(), nullable=False),
        sa.Column("method", sa.String(20), nullable=False),
        sa.Column("mpesa_code", sa.String(20), nullable=True, unique=True),
        sa.Column("recorded_by", sa.String(36), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_loan_repayments_loan_id", "loan_repayments", ["loan_id"])


def downgrade():
    op.drop_table("loan_repayments")
    op.drop_table("loans")
    op.drop_table("payouts")
