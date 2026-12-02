from collections.abc import Iterator
from typing import Any

import pytest
import sentry_sdk
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sentry_sdk.transport import Transport
from sentry_sdk.utils import match_regex_list

from dtuca.api import observability
from dtuca.api.app import create_app
from dtuca.api.clientip import ConfigError

DSN = "https://k@o0.ingest.de.sentry.io/1"


def test_off_without_dsn() -> None:
    assert observability.options({}) is None
    assert observability.options({"SENTRY_DSN": " "}) is None


def test_empty_strings_mean_unset() -> None:
    # The Dokploy compose passes unset variables through as "".
    assert observability.options({"SENTRY_DSN": "", "SENTRY_TRACES_SAMPLE_RATE": ""}) is None
    got = observability.options(
        {
            "SENTRY_DSN": DSN,
            "SENTRY_TRACES_SAMPLE_RATE": "",
            "SENTRY_ENVIRONMENT": "",
            "SENTRY_RELEASE": "",
        }
    )
    assert got is not None
    assert got["traces_sample_rate"] == 0.01
    assert got["environment"] is None and got["release"] is None


@pytest.mark.parametrize("rate", ["x", "2", "-0.1"])
def test_bad_rate(rate: str) -> None:
    with pytest.raises(ConfigError, match="SENTRY_TRACES_SAMPLE_RATE"):
        observability.options({"SENTRY_DSN": DSN, "SENTRY_TRACES_SAMPLE_RATE": rate})


@pytest.mark.parametrize(
    ("raw", "clean"),
    [
        ("/plan/import#v1.eJx_-A", "/plan/import#v1.[redacted]"),
        ("/plan/import%23v1.abc", "/plan/import%23v1.[redacted]"),
        ("/s/Ab3_x?y=1", "/s/[redacted]?y=1"),
        ("app/s/[slug]/page.tsx", "app/s/[slug]/page.tsx"),
        (
            "https://discord.com/api/webhooks/1/tok-en",
            "https://discord.com/api/webhooks/[redacted]",
        ),
    ],
)
def test_scrub_strings(raw: str, clean: str) -> None:
    assert observability.scrub(raw) == clean


def test_scrub_walks_containers() -> None:
    got = observability.scrub({"a": ["/s/abc", 1, None], "b": {"c": "#v1.x", "d": 2.5}})
    assert got == {"a": ["/s/[redacted]", 1, None], "b": {"c": "#v1.[redacted]", "d": 2.5}}


def test_scrub_query_values() -> None:
    got = observability.scrub({"query_string": "a=1&b=x", "url.full": "http://h/p?a=1&b=2#f"})
    assert got == {
        "query_string": "a=[Filtered]&b=[Filtered]",
        "url.full": "http://h/p?a=[Filtered]&b=[Filtered]#f",
    }
    span = observability.scrub({"http.query": {"value": "q=x", "type": "string"}})
    assert span == {"http.query": {"value": "q=[Filtered]", "type": "string"}}


class _Recorder(Transport):
    def __init__(self, options: dict[str, Any]) -> None:
        super().__init__(options)
        self.envelopes: list[str] = []

    def capture_envelope(self, envelope: Any) -> None:
        self.envelopes.append(
            "\n".join(
                str(i.get_event() or i.payload.get_bytes().decode("utf-8", "replace"))
                for i in envelope.items
            )
        )


@pytest.fixture
def recorder() -> Iterator[_Recorder]:
    env = {
        "SENTRY_DSN": DSN,
        "SENTRY_ENVIRONMENT": "test-env",
        "SENTRY_RELEASE": "abc123",
        "SENTRY_TRACES_SAMPLE_RATE": "1",
    }
    opts = observability.options(env) or {}
    rec = _Recorder(opts)
    sentry_sdk.init(**opts, transport=rec)
    yield rec
    sentry_sdk.get_client().close()


def test_error_event_is_private(recorder: _Recorder) -> None:
    # Sentinels are built at runtime: this file's own lines land in the event's source context.
    secret = "s3cret" + "-internal-" + "0" * 32
    ip = "203.0.113" + ".9"
    pat = "dtuca" + "_pat_test"
    note = "secret" + " note"
    payload = "SECRET" + "PAYLOAD"
    free = "free" + "text-query"
    app: FastAPI = create_app()

    @app.post("/boom")
    async def boom() -> None:
        raise RuntimeError("kaboom")

    with TestClient(app, raise_server_exceptions=False) as client:
        r = client.post(
            f"/boom?next=%23v1.{payload}&q={free}",
            json={"note": note},
            headers={
                "x-internal-auth": secret,
                "x-client-ip": ip,
                "cf-connecting-ip": ip,
                "authorization": "Bearer " + pat,
            },
        )
        client.get("/healthz")
    assert r.status_code == 500
    sentry_sdk.flush()
    sent = "\n".join(recorder.envelopes)
    assert "kaboom" in sent and "test-env" in sent and "abc123" in sent
    for leak in (secret, ip, pat, note, payload, free):
        assert leak not in sent
    assert '"is_segment":true' in sent  # a span was sent, so the span checks above are real
    assert "[Filtered]" in sent
    assert "ip_address" not in sent
    assert "/healthz" not in sent


def test_trace_headers_go_to_internal_services_only() -> None:
    opts = observability.options({"SENTRY_DSN": DSN})
    assert opts is not None
    (target,) = opts["trace_propagation_targets"]
    internal = [
        "http://localhost:8000/x",
        "http://127.0.0.1/",
        "http://compass-api-internal:8000/readyz",
        "http://ollama:11434/v1",
    ]
    external = [
        "https://llm.example.com/v1/chat/completions",
        "https://discord.com/api/webhooks/x",
        "https://api.cloudflare.com/client/v4",
        "https://evil.test/?u=http://localhost/",
    ]
    for url in internal:
        assert match_regex_list(url, [target], substring_matching=True), url
    for url in external:
        assert not match_regex_list(url, [target], substring_matching=True), url
