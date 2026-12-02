"""team_match_stats: penaltis señalados a favor de cada equipo (ESPN)

Revision ID: c8e2f4a6b1d9
Revises: a7d3e9b2c4f1
Create Date: 2026-12-02 00:00:00.000000

"""
from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c8e2f4a6b1d9'
down_revision: str | None = 'a7d3e9b2c4f1'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table('team_match_stats') as batch_op:
        batch_op.add_column(sa.Column('penalties', sa.Integer(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table('team_match_stats') as batch_op:
        batch_op.drop_column('penalties')
