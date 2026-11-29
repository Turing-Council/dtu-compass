from collections.abc import Callable
from pathlib import Path

import pytest

FIXTURES = Path(__file__).parent.parent / "fixtures" / "pipeline"


@pytest.fixture
def fx() -> Callable[[str], str]:
    """Load a saved real page from tests/fixtures/pipeline/."""
    return lambda name: (FIXTURES / name).read_text(encoding="utf-8")
