"""add_pages_crawled_to_sources

Revision ID: 2a4f8c901d32
Revises: 1bfd7b636081
Create Date: 2026-03-18 21:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '2a4f8c901d32'
down_revision: Union[str, None] = '1bfd7b636081'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('sources', schema=None) as batch_op:
        batch_op.add_column(sa.Column('pages_crawled', sa.Integer(), nullable=False, server_default='0'))
        batch_op.add_column(sa.Column('pages_detected', sa.Integer(), nullable=False, server_default='0'))


def downgrade() -> None:
    with op.batch_alter_table('sources', schema=None) as batch_op:
        batch_op.drop_column('pages_detected')
        batch_op.drop_column('pages_crawled')
