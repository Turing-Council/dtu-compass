from alembic import context

from dtuca.db.models import Base
from dtuca.db.session import make_engine

with make_engine().connect() as connection:
    context.configure(
        connection=connection, target_metadata=Base.metadata, compare_server_default=True
    )
    with context.begin_transaction():
        context.run_migrations()
