"""Production ASGI application. Launch behind an HTTPS reverse proxy."""
from fastapi import FastAPI, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, JSONResponse

from api_common import ASSETS, HEADERS, LIMIT, ROOT, ROUTES, allowed, evaluate, status
from api_schema import BODY, responses

app = FastAPI(title="CYBERGUARD", version="1.0", docs_url=None, redoc_url=None)


@app.middleware("http")
async def secure_response(request, call_next):
    response = await call_next(request)
    response.headers.update(HEADERS)
    return response


@app.get("/api/v1/health")
def health():
    return status()


def register(route):
    async def endpoint(request: Request):
        if request.headers.get("content-type", "").split(";")[0].strip().lower() != "application/json":
            return JSONResponse({"error": "Send application/json"}, status_code=415)
        if not allowed(request.client.host if request.client else "local"):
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


@app.get("/{asset:path}", include_in_schema=False)
def frontend(asset: str):
    if asset in ASSETS:
        return FileResponse(ROOT / ASSETS[asset])
    return JSONResponse({"error": "Unknown path"}, status_code=404)
