"""prompt strategy, answer language and page coverage

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-15 10:00:00.000000
"""
from __future__ import annotations

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa


revision: str = '0002'
down_revision: str | None = '0001'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table('user_preferences', schema=None) as batch_op:
        batch_op.add_column(
            sa.Column(
                'prompt_strategy',
                sa.String(length=24),
                nullable=False,
                server_default='instruction',
            )
        )
        batch_op.add_column(
            sa.Column(
                'answer_language',
                sa.String(length=16),
                nullable=False,
                server_default='auto',
            )
        )


def downgrade() -> None:
    with op.batch_alter_table('user_preferences', schema=None) as batch_op:
        batch_op.drop_column('answer_language')
        batch_op.drop_column('prompt_strategy')
