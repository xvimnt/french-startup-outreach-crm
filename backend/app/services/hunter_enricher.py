from typing import Any, Dict, Optional
import httpx
from fastapi import HTTPException
from app.config import get_settings

HUNTER_EMAIL_FINDER_URL = "https://api.hunter.io/v2/email-finder"


async def find_email_with_hunter(
    domain: str,
    first_name: str,
    last_name: str,
) -> Optional[Dict[str, Any]]:
    settings = get_settings()
    if not settings.is_hunter_configured:
        raise HTTPException(
            status_code=503,
            detail="Hunter.io no está configurado. Añade HUNTER_API_KEY en backend/.env.",
        )

    async with httpx.AsyncClient() as client:
        resp = await client.get(
            HUNTER_EMAIL_FINDER_URL,
            params={
                "domain": domain,
                "first_name": first_name,
                "last_name": last_name,
                "api_key": settings.hunter_api_key,
            },
            timeout=15.0,
        )
        if resp.status_code == 401:
            raise HTTPException(status_code=401, detail="HUNTER_API_KEY inválida.")
        if resp.status_code == 429:
            raise HTTPException(status_code=429, detail="Límite de créditos de Hunter.io alcanzado.")
        if resp.status_code != 200:
            return None

        data = (resp.json() or {}).get("data") or {}
        email = data.get("email")
        if not email:
            return None
        score = data.get("score") or 0
        verification = (data.get("verification") or {}).get("status")
        email_status = "verified" if (verification == "valid" or score >= 80) else "guessed"
        return {
            "email": email.strip().lower(),
            "score": score,
            "email_status": email_status,
        }
