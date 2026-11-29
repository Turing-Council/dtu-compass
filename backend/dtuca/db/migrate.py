"""``python -m dtuca.db.migrate``: ``alembic upgrade head`` from the installed package.

The container image has no ``alembic.ini`` (it lives next to ``pyproject.toml``, outside the
package), so this builds the config in code. ``DATABASE_URL`` comes from the environment.
"""

from pathlib import Path

from alembic import command
from alembic.config import Config


def main() -> None:
    config = Config()
    config.set_main_option("script_location", str(Path(__file__).parent / "alembic"))
    command.upgrade(config, "head")


if __name__ == "__main__":
    main()
