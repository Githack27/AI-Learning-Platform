"""Dedicated code service. No daemon socket, host mounts, or app credentials."""

import asyncio, base64, ctypes, hmac, json, logging, os, signal, time
from contextlib import asynccontextmanager, suppress
from pathlib import Path
from fastapi import FastAPI, Request, HTTPException
from pydantic import BaseModel, ConfigDict, Field, ValidationError

LANGUAGES = json.loads(Path("/app/languages.json").read_text())
ALLOWED = {item["id"] for item in LANGUAGES}
STUDENT = 10001


class BrokerFormatter(logging.Formatter):
    converter = time.gmtime


class CodeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    language: str
    action: str = "run"
    code: str = Field(min_length=1, max_length=65536)
    stdin: str = Field(default="", max_length=16384)


def kill_students():
    # UID-based cleanup catches detached descendants as well as direct children.
    for entry in Path("/proc").iterdir():
        if entry.name.isdigit():
            try:
                status = (entry / "status").read_text()
                uid = next(
                    line for line in status.splitlines() if line.startswith("Uid:")
                ).split()[1]
                if int(uid) == STUDENT:
                    os.kill(int(entry.name), signal.SIGKILL)
            except (
                ProcessLookupError,
                FileNotFoundError,
                PermissionError,
                StopIteration,
            ):
                pass


async def clean_workspace():
    kill_students()
    script = """import os
def remove(path):
 if os.path.islink(path) or not os.path.isdir(path): os.unlink(path); return
 os.chmod(path,0o700)
 for name in os.listdir(path): remove(os.path.join(path,name))
 os.rmdir(path)
for root in ('/work','/tmp'):
 for name in os.listdir(root):
  path=os.path.join(root,name)
  if os.lstat(path).st_uid==10001: remove(path)
"""
    process = await asyncio.create_subprocess_exec(
        "python3",
        "-I",
        "-c",
        script,
        user=STUDENT,
        group=STUDENT,
        extra_groups=[],
        env={"PATH": "/usr/bin:/bin"},
        stdout=asyncio.subprocess.DEVNULL,
        stderr=asyncio.subprocess.DEVNULL,
    )
    try:
        await asyncio.wait_for(process.wait(), 5)
    except BaseException:
        process.kill()
        await process.wait()
        raise
    if process.returncode:
        raise RuntimeError("Workspace cleanup failed.")


@asynccontextmanager
async def lifespan(app):
    if len(os.environ.get("CODE_RUNNER_TOKEN", "")) < 32:
        raise RuntimeError("Code runner authentication is not configured.")
    ctypes.CDLL(None).prctl(4, 0, 0, 0, 0)
    app.state.capacity = asyncio.Semaphore(1)
    app.state.ready = False
    await clean_workspace()
    app.state.ready = True
    yield
    kill_students()


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


@app.get("/health")
async def health(request: Request):
    if not request.app.state.ready:
        raise HTTPException(503, "Workspace is unavailable.")
    return {"status": "ok"}


@app.middleware("http")
async def authenticate(request, call_next):
    if request.url.path != "/health" and not hmac.compare_digest(
        request.headers.get("authorization", ""),
        "Bearer " + os.environ.get("CODE_RUNNER_TOKEN", ""),
    ):
        from fastapi.responses import JSONResponse

        return JSONResponse({"message": "Not authorized."}, status_code=401)
    return await call_next(request)


@app.get("/internal/languages")
async def languages():
    return LANGUAGES


class JudgeCase(BaseModel):
    model_config = ConfigDict(extra="forbid")
    input: str = Field(max_length=16384)
    output: str = Field(max_length=1024)


class JudgeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    language: str
    code: str = Field(min_length=1, max_length=65536)
    cases: list[JudgeCase] = Field(min_length=1, max_length=16)
    samples_only: bool


async def read_payload(request, model, limit):
    raw = bytearray()
    try:
        async with asyncio.timeout(5):
            async for part in request.stream():
                if len(raw) + len(part) > limit:
                    raise HTTPException(413, "Source request is too large.")
                raw.extend(part)
        return model.model_validate_json(raw)
    except (ValidationError, ValueError):
        raise HTTPException(400, "Invalid code request.")
    except TimeoutError:
        raise HTTPException(408, "Source upload timed out.")


@asynccontextmanager
async def workspace(request):
    if not request.app.state.ready or request.app.state.capacity.locked():
        raise HTTPException(503, "The compiler is busy. Please retry shortly.")
    async with request.app.state.capacity:
        try:
            yield
        finally:
            try:
                await clean_workspace()
            except Exception:
                request.app.state.ready = False
                logging.getLogger("uvicorn.error").error("Workspace cleanup failed; execution disabled.")


async def launch(request, payload, timeout=55):
    process = None
    try:
        encoded = base64.b64encode(json.dumps(payload).encode()).decode()
        parts = [encoded[i : i + 16000] for i in range(0, len(encoded), 16000)]
        env = {
            "PATH": "/usr/local/bin:/usr/bin:/bin",
            "HOME": "/work",
            "LANG": "C.UTF-8",
            "DOTNET_ROOT": "/usr/share/dotnet",
            "ED_PAYLOAD_COUNT": str(len(parts)),
            **{f"ED_PAYLOAD_{i}": part for i, part in enumerate(parts)},
        }
        process = await asyncio.create_subprocess_exec(
            "python3",
            "-I",
            "/opt/runner/entry.py",
            cwd="/work",
            env=env,
            user=STUDENT,
            group=STUDENT,
            extra_groups=[],
            start_new_session=True,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.DEVNULL,
        )

        async def collect():
            output = bytearray()
            while part := await process.stdout.read(8192):
                if len(output) + len(part) > 262144:
                    raise ValueError("Output exceeded its limit.")
                output.extend(part)
            await process.wait()
            return json.loads(output)

        task = asyncio.create_task(collect())
        try:
            async with asyncio.timeout(timeout):
                while not task.done():
                    await asyncio.wait({task}, timeout=0.25)
                    if await request.is_disconnected():
                        raise asyncio.CancelledError()
                return await task
        finally:
            if not task.done():
                task.cancel()
                with suppress(asyncio.CancelledError):
                    await task
    except (ValueError, TimeoutError, OSError):
        raise HTTPException(
            503,
            "The code worker reached its resource limit or could not complete this request.",
        )
    finally:
        kill_students()
        if process:
            await process.wait()


@app.post("/internal/code")
async def code(request: Request):
    payload = await read_payload(request, CodeRequest, 196608)
    if (
        payload.language not in ALLOWED
        or payload.action not in ("check", "run")
        or len(payload.code.encode()) > 65536
        or len(payload.stdin.encode()) > 16384
    ):
        raise HTTPException(400, "Unsupported language, action, or source size.")
    async with workspace(request):
        return await launch(request, payload.model_dump())


@app.post("/internal/judge")
async def judge(request: Request):
    payload = await read_payload(request, JudgeRequest, 512000)
    executable = {item["id"] for item in LANGUAGES if item["executable"]}
    if payload.language not in executable or len(payload.code.encode()) > 65536:
        raise HTTPException(400, "Unsupported challenge language or source size.")
    summary = {"passed": 0, "total": len(payload.cases), "samples": [], "runtimeMs": 0, "peakKiB": 0}
    async with workspace(request):
        prepared = await launch(request, {"language": payload.language, "action": "prepare", "code": payload.code})
        if prepared.get("status") == "unavailable":
            raise HTTPException(503, "Compiler unavailable.")
        if not prepared.get("ok"):
            return {**summary, "compiled": False, "compileMessage": (prepared.get("stderr") or prepared.get("stdout") or "Compilation failed.")[:1800]}
        for case in payload.cases:
            # The broker holds expected answers. The restricted process receives one input at a time.
            data = {"language": payload.language, "action": "case", "stdin": case.input,
                    "program": prepared.get("program"), "code": payload.code if payload.language == "sql" else ""}
            actual = await launch(request, data, timeout=12)
            if actual.get("status") == "unavailable":
                raise HTTPException(503, "Execution unavailable.")
            output = actual.get("stdout", "")
            passed = actual["ok"] and output.strip() == case.output.strip()
            summary["passed"] += int(passed)
            summary["runtimeMs"] += actual.get("durationMs", 0)
            summary["peakKiB"] = max(summary["peakKiB"], actual.get("peakKiB", 0))
            if payload.samples_only:
                summary["samples"].append({"passed": passed, "actual": output[:1600], "status": actual["status"]})
        return {**summary, "compiled": True}
