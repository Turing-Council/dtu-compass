"""``AUTH_ENABLED`` and the startup checks of web sign-in (``dtuca.api.web_auth``); the flow
itself is in tests/db/test_web_signin_db.py."""

import pytest
from catalogue.course_fixtures import FixedSnapshot
from catalogue.factories import snapshot
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient

from dtuca.api import web_auth
from dtuca.api.app import create_app
from dtuca.api.clientip import ConfigError

GOOD = {
    "AUTH_ENABLED": "true",
    "OIDC_ISSUER": "https://id.example/realms/turing-council",
    "OIDC_WEB_CLIENT_SECRET": "s",
    "SESSION_ENCRYPTION_KEY": Fernet.generate_key().decode(),
    "SITE_URL": "https://compass.example",
    "APP_ENV": "production",
    "DATABASE_URL": "postgresql+psycopg://u:p@db/dtuca",
}


@pytest.mark.parametrize("value", ["", "false", "0", "no"])
def test_off_by_default_no_route_exists_and_rest_is_as_before(
    monkeypatch: pytest.MonkeyPatch, value: str
) -> None:
    monkeypatch.setenv("AUTH_ENABLED", value)
    client = TestClient(create_app(FixedSnapshot(snapshot())), follow_redirects=False)
    for path in ("/api/auth/login", "/api/auth/callback", "/api/auth/me"):
        assert client.get(path).status_code == 404, path
    assert client.post("/api/auth/logout").status_code == 404
    client.cookies.update({"dtuca_session": "x", "__Host-dtuca_session": "x"})
    r = client.post("/api/v1/get_me", json={}, headers={"Origin": "http://localhost:3000"})
    assert r.status_code == 401 and r.json()["code"] == "sign_in_tool_not_on_rest"


def test_check_env_accepts_a_complete_configuration() -> None:
    web_auth.check_env(GOOD)
    rotating = f"{Fernet.generate_key().decode()}, {GOOD['SESSION_ENCRYPTION_KEY']}"
    web_auth.check_env(GOOD | {"SESSION_ENCRYPTION_KEY": rotating})
    web_auth.check_env({})  # off: nothing is required


@pytest.mark.parametrize(
    ("change", "match"),
    [
        ({"OIDC_ISSUER": ""}, "OIDC_ISSUER"),
        ({"OIDC_WEB_CLIENT_SECRET": ""}, "OIDC_WEB_CLIENT_SECRET"),
        ({"SESSION_ENCRYPTION_KEY": ""}, "SESSION_ENCRYPTION_KEY"),
        ({"DATABASE_URL": ""}, "DATABASE_URL"),
        ({"SESSION_ENCRYPTION_KEY": "too-short"}, "Fernet keys"),
        ({"SESSION_ENCRYPTION_KEY": f"{Fernet.generate_key().decode()},bad"}, "Fernet keys"),
        ({"SITE_URL": "http://compass.example"}, "https://"),
    ],
)
def test_check_env_refuses_missing_or_weak_settings(change: dict[str, str], match: str) -> None:
    with pytest.raises(ConfigError, match=match):
        web_auth.check_env(GOOD | change)


def test_plain_http_site_is_allowed_in_development_only() -> None:
    web_auth.check_env(GOOD | {"SITE_URL": "http://localhost:3000", "APP_ENV": "development"})
