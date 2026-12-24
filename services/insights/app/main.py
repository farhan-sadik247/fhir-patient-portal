from fastapi import Depends, FastAPI

from app.config import get_settings
from app.routers import insights, parse
from app.security import require_api_key

# Fail now if a variable is missing, not at the first request.
get_settings()

app = FastAPI(title="Insights service", version="0.1.0")

# Every route in these routers needs the API key.
app.include_router(parse.router, dependencies=[Depends(require_api_key)])
app.include_router(insights.router, dependencies=[Depends(require_api_key)])


@app.get("/health")
def health() -> dict[str, str]:
    """Is the service running? Open to everyone, so it says nothing more."""
    return {"status": "ok"}
