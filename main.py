"""Production ASGI application. Launch behind an HTTPS reverse proxy."""
import os

from fastapi import FastAPI, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse, Response

from api_common import HEADERS, LIMIT, NO_STORE, ROUTES, asset_response, STT_LIMIT, allowed, evaluate, evaluate_stt, evaluate_tts, status
from api_schema import BODY, responses

def client_ip(request):
    """Each visitor gets their own rate limit. On Vercel every request arrives from the platform's proxy,
    which sets x-real-ip itself (a visitor cannot forge it), so use that there."""
    if os.environ.get("VERCEL"):
        forwarded = request.headers.get("x-real-ip") or request.headers.get("x-forwarded-for", "").split(",")[0]
        if forwarded.strip():
            return forwarded.strip()
    return request.client.host if request.client else "local"


app = FastAPI(title="CYBERGUARD", version="1.0", docs_url=None, redoc_url=None)


@app.middleware("http")
async def secure_response(request, call_next):
    response = await call_next(request)
    response.headers.update(HEADERS)
    response.headers.setdefault("Cache-Control", NO_STORE)
    return response


@app.get("/api/v1/health")
def health():
    return status()


def register(route):
    async def endpoint(request: Request):
        if request.headers.get("content-type", "").split(";")[0].strip().lower() != "application/json":
            return JSONResponse({"error": "Send application/json"}, status_code=415)
        if not allowed(client_ip(request)):
            return JSONResponse({"error": "Please try again in a minute"}, status_code=429)
        raw = bytearray()
        async for chunk in request.stream():
            if len(raw) + len(chunk) > LIMIT:
                return JSONResponse({"error": "Request too large"}, status_code=413)
            raw.extend(chunk)
        # Link scanning and LLM calls block for seconds; keep them off the event loop.
        code, result = await run_in_threadpool(evaluate, route, bytes(raw))
        return JSONResponse(result, status_code=code)

    app.add_api_route("/api/v1/" + route, endpoint, methods=["POST"], name=route.replace("/", "_"),
        responses=responses(route), openapi_extra={"requestBody": BODY})


for route in ROUTES:
    register(route)


@app.post("/api/v1/tts", include_in_schema=False)
async def tts_endpoint(request: Request):
    if request.headers.get("content-type", "").split(";")[0].strip().lower() != "application/json":
        return JSONResponse({"error": "Send application/json"}, status_code=415)
    if not allowed(client_ip(request)):
        return JSONResponse({"error": "Please try again in a minute"}, status_code=429)
    raw = bytearray()
    async for chunk in request.stream():
        if len(raw) + len(chunk) > LIMIT:
            return JSONResponse({"error": "Request too large"}, status_code=413)
        raw.extend(chunk)
    code, body, mime = await run_in_threadpool(evaluate_tts, bytes(raw))
    if mime == "application/json":
        return JSONResponse(body, status_code=code)
    return Response(content=body, media_type=mime, status_code=code)


@app.post("/api/v1/stt", include_in_schema=False)
async def stt_endpoint(request: Request):
    if request.headers.get("content-type", "").split(";")[0].strip().lower() != "application/json":
        return JSONResponse({"error": "Send application/json"}, status_code=415)
    if not allowed(client_ip(request)):
        return JSONResponse({"error": "Please try again in a minute"}, status_code=429)
    raw = bytearray()
    async for chunk in request.stream():
        if len(raw) + len(chunk) > STT_LIMIT:
            return JSONResponse({"error": "Request too large"}, status_code=413)
        raw.extend(chunk)
    code, body = await run_in_threadpool(evaluate_stt, bytes(raw))
    return JSONResponse(body, status_code=code)


@app.get("/{asset:path}", include_in_schema=False)
def frontend(asset: str, request: Request):
    found = asset_response(asset, request.url.query, request.headers.get("accept-encoding", ""))
    if found is None:
        return JSONResponse({"error": "Unknown path"}, status_code=404)
    return Response(found[0], headers=found[1])
