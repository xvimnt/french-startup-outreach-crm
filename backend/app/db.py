from typing import Optional
from supabase import Client, create_client
from fastapi import HTTPException
from app.config import get_settings

_client: Optional[Client] = None


def get_supabase() -> Client:
    global _client
    settings = get_settings()
    if not settings.is_supabase_configured:
        raise HTTPException(
            status_code=503,
            detail="Supabase is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in backend/.env.",
        )
    if _client is None:
        _client = create_client(settings.supabase_url, settings.supabase_service_role_key)
    return _client
