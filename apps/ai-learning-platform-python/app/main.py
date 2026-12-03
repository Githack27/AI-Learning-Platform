"""Internal service foundation. Add AI workload routers without changing container lifecycle."""

import asyncio
import os
import hmac
import json
import sys
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, Response
from redis.asyncio import Redis
from .proctor import router as proctor_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    # One bounded pool per process, reused across requests and closed on shutdown.
    app.state.http = httpx.AsyncClient(
        timeout=httpx.Timeout(5.0, connect=2.0),
        limits=httpx.Limits(max_connections=32, max_keepalive_connections=8),
        trust_env=False,
    )
    app.state.redis = Redis.from_url(
        os.environ.get("REDIS_URL", "redis://localhost:6379/1"),
        max_connections=8,
        socket_connect_timeout=2,
        socket_timeout=2,
        decode_responses=True,
    )
    try:
        yield
    finally:
        await app.state.redis.aclose()
        await app.state.http.aclose()


app = FastAPI(title="AI Learning Platform — Python Services", lifespan=lifespan)
app.include_router(proctor_router)
extract_semaphore = asyncio.Semaphore(1)
assessment_semaphore = extract_semaphore

@app.post('/internal/assessments/{operation}')
async def assessment_document(operation: str, request: Request):
    secret = os.environ.get('KNOWLEDGE_INTERNAL_TOKEN', '')
    if not secret or not hmac.compare_digest(request.headers.get('authorization', ''), f'Bearer {secret}'):
        return JSONResponse({'message': 'Not authorized.'}, status_code=401)
    if operation not in ('paper', 'ocr'):
        return JSONResponse({'message': 'Unknown operation.'}, status_code=404)
    if assessment_semaphore.locked():
        return JSONResponse({'message': 'Document processor is busy.'}, status_code=503)
    async with assessment_semaphore:
        limit = 100000 if operation == 'paper' else 25 * 1024 * 1024
        data = bytearray()
        try:
            async with asyncio.timeout(30):
                async for part in request.stream():
                    if len(data) + len(part) > limit:
                        return JSONResponse({'message': 'Document too large.'}, status_code=413)
                    data.extend(part)
        except TimeoutError:
            return JSONResponse({'message': 'Upload timed out.'}, status_code=408)
        process = await asyncio.create_subprocess_exec(sys.executable, '-m', 'app.assessments', operation, stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL, start_new_session=True, env={'PATH': os.environ.get('PATH', '/usr/bin:/bin'), 'LANG': 'C.UTF-8', 'HOME': '/tmp', 'OMP_THREAD_LIMIT': '1'})
        try:
            stdout, _ = await asyncio.wait_for(process.communicate(bytes(data)), timeout=210 if operation == 'ocr' else 20)
            if process.returncode != 0 or len(stdout) > (14 * 1024 * 1024 if operation == 'ocr' else 2 * 1024 * 1024):
                return JSONResponse({'message': 'Document cannot be processed safely.'}, status_code=422)
            return Response(stdout, media_type='application/pdf' if operation == 'paper' else 'application/json', headers={'Cache-Control': 'no-store'})
        except asyncio.TimeoutError:
            return JSONResponse({'message': 'Document processing timed out.'}, status_code=422)
        finally:
            if process.returncode is None:
                import signal
                try:
                    os.killpg(process.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                await process.wait()

@app.post('/internal/knowledge/extract')
async def extract_knowledge(request: Request):
    secret = os.environ.get('KNOWLEDGE_INTERNAL_TOKEN', '')
    if not secret or not hmac.compare_digest(request.headers.get('authorization', ''), f'Bearer {secret}'):
        return JSONResponse({'message': 'Not authorized.'}, status_code=401)
    content_type = request.headers.get('content-type', '').split(';')[0].strip().lower()
    binary_mime = request.headers.get('x-document-mime', '').split(';')[0].strip().lower()
    max_bytes = 100 * 1024 * 1024 if content_type == 'application/octet-stream' else 29 * 1024 * 1024
    async with extract_semaphore:
        data = bytearray()
        try:
            async with asyncio.timeout(45):
                async for part in request.stream():
                    data.extend(part)
                    if len(data) > max_bytes:
                        return JSONResponse({'message': 'Document too large.'}, status_code=413)
        except TimeoutError:
            return JSONResponse({'message': 'Document upload timed out.'}, status_code=408)
        cmd = [sys.executable, '-m', 'app.extractor']
        if content_type == 'application/octet-stream' and binary_mime:
            cmd.extend(['--mime', binary_mime])
        process = await asyncio.create_subprocess_exec(*cmd, stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
        try:
            stdout, _ = await asyncio.wait_for(process.communicate(bytes(data)), timeout=60)
            if process.returncode != 0:
                return JSONResponse({'message': 'Document extraction failed.'}, status_code=422)
            return JSONResponse(json.loads(stdout))
        except asyncio.TimeoutError:
            process.kill()
            await process.wait()
            return JSONResponse({'message': 'Document extraction timed out.'}, status_code=422)
        finally:
            if process.returncode is None:
                process.kill()
                await process.wait()


@app.get("/health")
async def health():
    return {"status": "ok", "service": "ai-learning-platform-python"}


@app.get("/ready")
async def ready(request: Request):
    async def check_http(url: str):
        response = await request.app.state.http.get(url)
        response.raise_for_status()
        return True

    gateway = os.environ.get("LITELLM_BASE_URL", "http://litellm:4000").rstrip("/")
    vector_health = os.environ.get("MILVUS_HEALTH_URL", "http://milvus:9091/healthz")
    checks = await asyncio.gather(
        request.app.state.redis.ping(),
        check_http(f"{gateway}/health/readiness"),
        check_http(vector_health),
        return_exceptions=True,
    )
    dependencies = dict(zip(("redis", "litellm", "milvus"), (not isinstance(result, BaseException) and bool(result) for result in checks)))
    healthy = all(dependencies.values())
    return JSONResponse(
        {"status": "ok" if healthy else "unavailable", "dependencies": dependencies},
        status_code=200 if healthy else 503,
        headers={"Cache-Control": "no-store"},
    )
