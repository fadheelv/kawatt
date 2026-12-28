"""keep the hours behind a daily forecast"""

import sqlalchemy as sa

from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Nullable without a default: instant, and older forecasts simply have no hours.
    op.add_column("forecasts", sa.Column("hourly_kwh", sa.ARRAY(sa.Double()), nullable=True))


def downgrade() -> None:
    op.drop_column("forecasts", "hourly_kwh")
