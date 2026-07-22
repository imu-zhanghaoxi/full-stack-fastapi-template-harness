"""Add research_session table

Revision ID: a7b3c9d1e2f4
Revises: fe56fa70289e
Create Date: 2026-07-22 08:45:00.000000

"""
from alembic import op
import sqlalchemy as sa
import sqlmodel.sql.sqltypes


revision = "a7b3c9d1e2f4"
down_revision = "fe56fa70289e"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "researchsession",
        sa.Column("title", sqlmodel.sql.sqltypes.AutoString(length=255), nullable=False),
        sa.Column("final_answer", sqlmodel.sql.sqltypes.AutoString(), nullable=True),
        sa.Column("turn_count", sa.Integer(), nullable=False),
        sa.Column("plan_findings", sqlmodel.sql.sqltypes.AutoString(), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("owner_id", sa.Uuid(), nullable=False),
        sa.Column("turns_json", sqlmodel.sql.sqltypes.AutoString(), nullable=False),
        sa.Column("citations_json", sqlmodel.sql.sqltypes.AutoString(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["owner_id"], ["user.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_researchsession_owner_id"), "researchsession", ["owner_id"], unique=False
    )


def downgrade():
    op.drop_index(op.f("ix_researchsession_owner_id"), table_name="researchsession")
    op.drop_table("researchsession")
