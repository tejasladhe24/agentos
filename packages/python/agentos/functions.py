"""agentos.functions — durable function SDK (ticket 140)."""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any

from fastapi import FastAPI, Request, Response

FUNCTIONS_HMAC_HEADER = "x-agentos-functions-signature"
FUNCTIONS_TS_HEADER = "x-agentos-functions-timestamp"
HMAC_REPLAY_WINDOW_MS = 5 * 60 * 1000

_UNIT_MS = {
    "ms": 1,
    "s": 1000,
    "m": 60_000,
    "h": 3_600_000,
    "d": 86_400_000,
}


def parse_duration_ms(value: str | int | float | None, fallback_ms: int = 7 * 86_400_000) -> int:
    if isinstance(value, (int, float)) and value >= 0:
        return int(value)
    if not isinstance(value, str):
        return fallback_ms
    match = re.match(r"^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d)$", value.strip(), re.I)
    if not match:
        return fallback_ms
    amount = float(match.group(1))
    unit = match.group(2).lower()
    return int(amount * _UNIT_MS[unit])


def _timing_safe_eq(a: str, b: str) -> bool:
    if len(a) != len(b):
        return False
    result = 0
    for x, y in zip(a.encode(), b.encode(), strict=True):
        result |= x ^ y
    return result == 0


def verify_functions_request(
    secret: str,
    body: str,
    timestamp_header: str | None,
    signature_header: str | None,
    now_ms: int | None = None,
    window_ms: int = HMAC_REPLAY_WINDOW_MS,
) -> tuple[bool, str]:
    if not timestamp_header or not signature_header:
        return False, "missing signature headers"
    try:
        ts = int(timestamp_header)
    except ValueError:
        return False, "invalid timestamp"
    now = now_ms if now_ms is not None else int(time.time() * 1000)
    if abs(now - ts) > window_ms:
        return False, "timestamp outside replay window"
    payload = f"{timestamp_header}.{body}".encode()
    expected = hmac.new(secret.encode(), payload, hashlib.sha256).hexdigest()
    if not _timing_safe_eq(expected, signature_header):
        return False, "bad signature"
    return True, ""


@dataclass
class StepRunContext:
    idempotency_key: str


@dataclass
class FunctionEvent:
    id: str
    topic: str
    data: Any
    user_id: str | None = None
    org_id: str | None = None


class StepInterrupt(Exception):
    def __init__(self, result: dict[str, Any]) -> None:
        super().__init__("step interrupt")
        self.result = result


@dataclass
class DefinedFunction:
    id: str
    on: list[str]
    handler: Callable[..., Awaitable[Any]]
    match: dict[str, Any] | None = None
    concurrency: int | None = None
    idempotency_key: str | None = None


def define_function(
    *,
    id: str,
    on: str | list[str],
    match: dict[str, Any] | None = None,
    concurrency: int | None = None,
    idempotency_key: str | None = None,
) -> Callable[[Callable[..., Awaitable[Any]]], DefinedFunction]:
    """Decorator / factory mirroring TS `defineFunction`."""

    topics = [on] if isinstance(on, str) else list(on)
    if not id.strip() or not topics:
        raise ValueError("define_function requires id and on")

    def wrap(handler: Callable[..., Awaitable[Any]]) -> DefinedFunction:
        return DefinedFunction(
            id=id.strip(),
            on=topics,
            handler=handler,
            match=match,
            concurrency=concurrency,
            idempotency_key=idempotency_key,
        )

    return wrap


@dataclass
class StepTools:
    _run_id: str
    _memo: dict[str, Any]
    _fencing_epoch: int
    _now_ms: Callable[[], int]
    _publish: Callable[[str, Any], Awaitable[None]] | None = None

    async def run(self, step_key: str, fn: Callable[[StepRunContext], Awaitable[Any] | Any]) -> Any:
        if step_key in self._memo:
            return self._memo[step_key]
        idem = hashlib.sha256(f"{self._run_id}:{step_key}".encode()).hexdigest()
        result = fn(StepRunContext(idempotency_key=idem))
        if isinstance(result, Awaitable):
            result = await result
        raise StepInterrupt(
            {
                "status": "step",
                "stepKey": step_key,
                "result": _jsonable(result),
                "fencingEpoch": self._fencing_epoch,
            }
        )

    async def wait_for_event(
        self,
        step_key: str,
        *,
        event: str,
        match: str | None = None,
        value: Any = None,
        timeout: str | int | None = "7d",
    ) -> Any:
        if step_key in self._memo:
            return self._memo[step_key]
        timeout_ms = parse_duration_ms(timeout)
        raise StepInterrupt(
            {
                "status": "waiting",
                "stepKey": step_key,
                "wait": {
                    "event": event,
                    "matchPath": match or "",
                    "matchValue": value,
                    "timeoutAt": _iso(self._now_ms() + timeout_ms),
                },
                "fencingEpoch": self._fencing_epoch,
            }
        )

    async def sleep(self, step_key: str, duration: str | int) -> None:
        if step_key in self._memo:
            return
        timeout_ms = parse_duration_ms(duration, 0)
        raise StepInterrupt(
            {
                "status": "sleep",
                "stepKey": step_key,
                "sleepUntil": _iso(self._now_ms() + timeout_ms),
                "fencingEpoch": self._fencing_epoch,
            }
        )

    async def send_event(self, step_key: str, topic: str, payload: Any = None) -> None:
        async def _publish(_ctx: StepRunContext) -> dict[str, Any]:
            if self._publish:
                await self._publish(topic, payload)
            return {"topic": topic, "payload": payload}

        await self.run(step_key, _publish)


def _iso(ms: int) -> str:
    from datetime import datetime, timezone

    return (
        datetime.fromtimestamp(ms / 1000, tz=timezone.utc)
        .isoformat(timespec="milliseconds")
        .replace("+00:00", "Z")
    )


def _jsonable(value: Any) -> Any:
    """Convert Pydantic models / nested values into JSON-serializable data."""
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    if hasattr(value, "model_dump"):
        return value.model_dump(mode="json", exclude_none=True)
    if isinstance(value, dict):
        return {str(k): _jsonable(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_jsonable(v) for v in value]
    if isinstance(value, (bytes, bytearray)):
        return value.decode("utf-8", errors="replace")
    return value


async def execute_function_invoke(
    defn: DefinedFunction,
    body: dict[str, Any],
    *,
    publish: Callable[[str, Any], Awaitable[None]] | None = None,
    now_ms: Callable[[], int] | None = None,
) -> dict[str, Any]:
    memo = dict(body.get("memo") or {})
    fencing = int(body["fencingEpoch"])
    event_raw = body["event"]
    event = FunctionEvent(
        id=str(event_raw.get("id", "")),
        topic=str(event_raw.get("topic", "")),
        data=event_raw.get("data"),
        user_id=event_raw.get("userId"),
        org_id=event_raw.get("orgId"),
    )
    clock = now_ms or (lambda: int(time.time() * 1000))
    step = StepTools(
        _run_id=str(body["runId"]),
        _memo=memo,
        _fencing_epoch=fencing,
        _now_ms=clock,
        _publish=publish,
    )
    try:
        result = await defn.handler(event=event, step=step, memo=memo, run_id=body["runId"])
        return {
            "status": "complete",
            "result": _jsonable(result),
            "fencingEpoch": fencing,
        }
    except StepInterrupt as interrupt:
        return _jsonable(interrupt.result)
    except Exception as exc:  # noqa: BLE001
        return {"status": "error", "error": str(exc), "fencingEpoch": fencing}


def serve_functions(
    app: FastAPI,
    defs: list[DefinedFunction],
    *,
    secret: str | None = None,
    publish: Callable[[str, Any], Awaitable[None]] | None = None,
    mount_prefix: str = "/_functions",
) -> None:
    by_id = {d.id: d for d in defs}
    if len(by_id) != len(defs):
        raise ValueError("serve_functions: duplicate function ids")

    resolved_secret = (secret or os.environ.get("AGENT_OS_FUNCTIONS_HMAC_SECRET") or "").strip()

    @app.post(f"{mount_prefix}/{{function_id}}")
    async def invoke(function_id: str, request: Request) -> Response:
        defn = by_id.get(function_id)
        if not defn:
            return Response(
                content=json.dumps({"error": "function not found"}),
                status_code=404,
                media_type="application/json",
            )
        raw = (await request.body()).decode()
        if not resolved_secret:
            return Response(
                content=json.dumps({"error": "functions HMAC secret not configured"}),
                status_code=500,
                media_type="application/json",
            )
        ok, reason = verify_functions_request(
            resolved_secret,
            raw,
            request.headers.get(FUNCTIONS_TS_HEADER),
            request.headers.get(FUNCTIONS_HMAC_HEADER),
        )
        if not ok:
            return Response(
                content=json.dumps({"error": "unauthorized", "reason": reason}),
                status_code=401,
                media_type="application/json",
            )
        body = json.loads(raw)
        result = await execute_function_invoke(defn, body, publish=publish)
        return Response(
            content=json.dumps(result),
            status_code=200,
            media_type="application/json",
        )
