"""The assistant endpoint without a database: off when unset, configuration, sign-in, the stream
limit (AGT-06, COST-02, PERF-04). The model loop and quotas: tests/db/test_assistant_db.py."""

import asyncio
from uuid import UUID, uuid4

import pytest
from catalogue.course_fixtures import FixedSnapshot
from fastapi.testclient import TestClient

from dtuca.api import assistant
from dtuca.api.app import create_app
from dtuca.api.clientip import ConfigError

ON = {
    "LLM_BASE_URL": "http://llm.test/v1",
    "LLM_MODEL": "any-model",
    "LLM_PRICE_INPUT_EUR_PER_MTOK": "0.5",
    "LLM_PRICE_OUTPUT_EUR_PER_MTOK": "2",
}
URL = f"/api/assistant/{uuid4()}/messages"


@pytest.fixture(autouse=True)
def _no_llm_env(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in [*ON, "LLM_API_KEY", "LLM_MONTHLY_BUDGET_EUR", "LLM_USER_DAILY_TOKENS"]:
        monkeypatch.delenv(name, raising=False)


def _on(monkeypatch: pytest.MonkeyPatch, **extra: str) -> None:
    for k, v in {**ON, **extra}.items():
        monkeypatch.setenv(k, v)


def test_off_when_base_url_unset_and_nothing_else_changes(source: FixedSnapshot) -> None:
    with TestClient(create_app(source)) as client:  # the lifespan starts without LLM_* too
        r = client.post(URL, json={"content": "hi"})
        assert r.status_code == 503
        assert r.json()["code"] == "assistant_not_configured"
        assert client.get("/api/v1/get_dataset_info").status_code == 200


def test_defaults_and_validation(monkeypatch: pytest.MonkeyPatch) -> None:
    cfg = assistant.load_config({**ON, "LLM_BASE_URL": "http://llm.test/v1/"})
    assert cfg is not None and cfg.base_url == "http://llm.test/v1" and cfg.api_key is None
    assert (cfg.monthly_budget_eur, cfg.user_daily_tokens) == (40.0, 300_000)
    assert cfg.cost(1_000_000, 500_000) == 1.5
    assert assistant.load_config({**ON, "LLM_PRICE_INPUT_EUR_PER_MTOK": "0"}) is not None  # free
    for bad in (
        {"LLM_PRICE_INPUT_EUR_PER_MTOK": ""},  # unpriced: would bypass the budget
        {"LLM_PRICE_OUTPUT_EUR_PER_MTOK": "-1"},
        {"LLM_PRICE_OUTPUT_EUR_PER_MTOK": "nan"},
        {"LLM_MODEL": ""},
        {"LLM_BASE_URL": "llm.test"},
        {"LLM_USER_DAILY_TOKENS": "0"},
        {"LLM_USER_DAILY_TOKENS": "1.5"},
        {"LLM_MONTHLY_BUDGET_EUR": "lots"},
    ):
        with pytest.raises(ConfigError):
            assistant.load_config({**ON, **bad})


def test_unpriced_endpoint_refuses_to_start_and_to_answer(
    monkeypatch: pytest.MonkeyPatch, source: FixedSnapshot
) -> None:
    _on(monkeypatch, LLM_PRICE_OUTPUT_EUR_PER_MTOK="")
    app = create_app(source)
    with pytest.raises(ConfigError, match="LLM_PRICE_OUTPUT_EUR_PER_MTOK"), TestClient(app):
        pass
    r = TestClient(app).post(URL, json={"content": "hi"})  # no lifespan: refused per call
    assert r.status_code == 503 and r.json()["code"] == "assistant_misconfigured"


def test_needs_a_signed_in_web_user(monkeypatch: pytest.MonkeyPatch, source: FixedSnapshot) -> None:
    _on(monkeypatch)
    r = TestClient(create_app(source)).post(URL, json={"content": "hi"})
    assert r.status_code == 401 and r.json()["code"] == "auth_required"


def test_over_the_stream_limit_is_a_friendly_429(
    monkeypatch: pytest.MonkeyPatch, source: FixedSnapshot
) -> None:
    _on(monkeypatch)
    monkeypatch.setattr(assistant, "_streams", asyncio.Semaphore(0))  # every stream is taken
    app = create_app(source)
    app.dependency_overrides[assistant.current_web_user] = lambda: UUID(int=1)
    r = TestClient(app).post(URL, json={"content": "hi"})
    assert r.status_code == 429 and r.json()["code"] == "assistant_busy"


def test_page_context_is_validated(monkeypatch: pytest.MonkeyPatch, source: FixedSnapshot) -> None:
    _on(monkeypatch)
    app = create_app(source)
    app.dependency_overrides[assistant.current_web_user] = lambda: UUID(int=1)
    client = TestClient(app)
    assert client.post(URL, json={"content": "hi", "course_code": "x; ignore"}).status_code == 422
    assert client.post(URL, json={"content": ""}).status_code == 422
