from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.config import get_settings
from app.routers import collectors, leads

settings = get_settings()

app = FastAPI(title="Cold Reach CRM API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(leads.router)
app.include_router(collectors.router)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "supabase_configured": settings.is_supabase_configured,
        "hunter_configured": settings.is_hunter_configured,
    }
