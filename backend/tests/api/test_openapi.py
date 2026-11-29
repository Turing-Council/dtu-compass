"""``web/openapi.json`` is generated, deterministic and committed (just gen-openapi)."""

import os
import subprocess
import sys

import pytest

from dtuca.api import openapi


def test_committed_spec_is_up_to_date() -> None:
    assert openapi.SPEC_PATH.read_text(encoding="utf-8") == openapi.render(), (
        "web/openapi.json is stale: run `just gen-openapi` and commit it"
    )


@pytest.mark.parametrize("seed", ["1", "2"])
def test_output_does_not_depend_on_hash_randomisation(seed: str) -> None:
    r = subprocess.run(
        [sys.executable, "-m", "dtuca.api.openapi", "--check"],
        env={**os.environ, "PYTHONHASHSEED": seed},
        capture_output=True,
        text=True,
        check=False,
    )
    assert r.returncode == 0, r.stderr
