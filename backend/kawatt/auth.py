import hmac
from typing import Annotated

from fastapi import Depends, Header, HTTPException

from kawatt.config import Settings, get_settings


def require_api_key(
    settings: Annotated[Settings, Depends(get_settings)],
    x_api_key: Annotated[str, Header()] = "",
) -> None:
    expected = (settings.ingest_api_key or "").encode()
    if not expected or not hmac.compare_digest(
        x_api_key.encode("utf-8", "surrogateescape"), expected
    ):
        raise HTTPException(401, "Missing or wrong API key")
