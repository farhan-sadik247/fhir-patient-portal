import secrets
from typing import Annotated

from fastapi import Depends, HTTPException, Security
from fastapi.security import APIKeyHeader

from app.config import Settings, get_settings

# auto_error=False: we answer a missing key ourselves, the same as a wrong one.
api_key_header = APIKeyHeader(name="X-API-Key", auto_error=False)


def require_api_key(
    settings: Annotated[Settings, Depends(get_settings)],
    api_key: Annotated[str | None, Security(api_key_header)] = None,
) -> None:
    """Stop the request with a 401 unless it carries our API key."""
    expected = settings.insights_api_key.get_secret_value()
    # compare_digest takes equally long wherever the first difference is, so
    # the response time doesn't reveal how much of a guess was right.
    if api_key is None or not secrets.compare_digest(
        api_key.encode(), expected.encode()
    ):
        raise HTTPException(status_code=401, detail="Missing or wrong API key")
