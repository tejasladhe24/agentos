"""Tests for agentos.functions (ticket 140)."""

from __future__ import annotations

import hashlib
import hmac
import json
import time

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from agentos import functions


@pytest.mark.asyncio
async def test_step_replay_and_wait() -> None:
    side_effects = {"n": 0}

    @functions.define_function(id="demo", on="demo.event")
    async def demo(*, event, step, **_):  # noqa: ANN001
        async def a(_ctx):
            side_effects["n"] += 1
            return {"ok": True}

        await step.run("a", a)
        await step.wait_for_event(
            "w",
            event="hitl.resolved",
            match="data.approvalId",
            value="a1",
        )
        return {"done": True}

    first = await functions.execute_function_invoke(
        demo,
        {
            "runId": "r1",
            "event": {"id": "e", "topic": "demo.event", "data": {}},
            "memo": {},
            "fencingEpoch": 1,
        },
    )
    assert first["status"] == "step"
    assert side_effects["n"] == 1

    second = await functions.execute_function_invoke(
        demo,
        {
            "runId": "r1",
            "event": {"id": "e", "topic": "demo.event", "data": {}},
            "memo": {"a": {"ok": True}},
            "fencingEpoch": 2,
        },
    )
    assert second["status"] == "waiting"
    assert side_effects["n"] == 1


@pytest.mark.asyncio
async def test_step_result_serializes_pydantic_models() -> None:
    from pydantic import BaseModel

    class Row(BaseModel):
        id: str
        title: str

    @functions.define_function(id="pyd", on="t")
    async def handler(*, step, **_):  # noqa: ANN001
        async def make(_ctx):
            return Row(id="1", title="Pay")

        await step.run("a", make)
        return {"ok": True}

    first = await functions.execute_function_invoke(
        handler,
        {
            "runId": "r",
            "event": {"id": "e", "topic": "t", "data": {}},
            "memo": {},
            "fencingEpoch": 1,
        },
    )
    assert first["status"] == "step"
    assert first["result"] == {"id": "1", "title": "Pay"}
    # Must be plain JSON.
    import json

    json.dumps(first)


def test_serve_functions_hmac() -> None:
    @functions.define_function(id="x", on="t")
    async def handler(**_):  # noqa: ANN003
        return {"ok": True}

    app = FastAPI()
    secret = "s3cret"
    functions.serve_functions(app, [handler], secret=secret)
    client = TestClient(app)

    body = json.dumps(
        {
            "runId": "r",
            "event": {"id": "e", "topic": "t", "data": {}},
            "memo": {},
            "fencingEpoch": 1,
        }
    )
    unsigned = client.post("/_functions/x", content=body)
    assert unsigned.status_code == 401

    ts = str(int(time.time() * 1000))
    sig = hmac.new(
        secret.encode(),
        f"{ts}.{body}".encode(),
        hashlib.sha256,
    ).hexdigest()
    signed = client.post(
        "/_functions/x",
        content=body,
        headers={
            functions.FUNCTIONS_TS_HEADER: ts,
            functions.FUNCTIONS_HMAC_HEADER: sig,
        },
    )
    assert signed.status_code == 200
    assert signed.json()["status"] == "complete"
