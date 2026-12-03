"""JSON API contract shared by the booth server and the FastAPI deployment."""
INPUT = {"type": "object", "required": ["text"], "properties": {
    "text": {"type": "string", "minLength": 1, "maxLength": 4000},
    "online": {"type": "boolean", "default": False, "description": "Only true permits this request to use configured AI and live link checks."},
    "language": {"type": "string", "enum": ["en", "ko"], "default": "en"},
    "history": {"type": "array", "description": "assistant only: prior turns [{role, text}]", "items": {"type": "object"}},
    "context": {"type": "string", "description": "assistant only: summary of the visitor's last check"}}}
BODY = {"required": True, "content": {"application/json": {"schema": INPUT}}}


def responses(route):
    fields = ["answer"] if route == "assistant" else ["level", "assessment", "indicators", "summary", "action", "actions", "limitation", "analysis"]
    data = {"type": "object", "required": fields, "properties": {
        key: {"type": "array", "items": {"type": "object" if key == "indicators" else "string"}} if key in ("indicators", "actions") else {"type": "object"} if key == "analysis" else {"type": "string"}
        for key in fields}}
    result = {"200": {"description": "Analysis result", "content": {"application/json": {"schema": data}}}}
    result.update({code: {"description": label} for code, label in (
        ("413", "Body too large"), ("415", "Expected application/json"),
        ("422", "Invalid input"), ("429", "Rate limit reached"))})
    return result


def document(routes):
    paths = {"/api/v1/" + route: {"post": {"requestBody": BODY, "responses": responses(route)}} for route in routes}
    paths["/api/v1/health"] = {"get": {"responses": {"200": {"description": "Service available"}}}}
    return {"openapi": "3.0.3", "info": {"title": "CYBERGUARD", "version": "1.0"}, "paths": paths}
