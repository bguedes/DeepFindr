"""add_crawl_metrics_to_sources

Revision ID: 3b9e2f1a8c47
Revises: 2a4f8c901d32
Create Date: 2026-03-19 22:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '3b9e2f1a8c47'
down_revision: Union[str, None] = '2a4f8c901d32'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('sources', schema=None) as batch_op:
        batch_op.add_column(sa.Column('failed_pages', sa.Integer(), nullable=False, server_default='0'))
        batch_op.add_column(sa.Column('crawl_duration_s', sa.Integer(), nullable=False, server_default='0'))
        batch_op.add_column(sa.Column('sections', sa.JSON(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table('sources', schema=None) as batch_op:
        batch_op.drop_column('sections')
        batch_op.drop_column('crawl_duration_s')
        batch_op.drop_column('failed_pages')
