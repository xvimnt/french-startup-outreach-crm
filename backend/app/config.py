from functools import lru_cache
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    supabase_url: str = ""
    supabase_service_role_key: str = ""
    hunter_api_key: str = ""
    cors_origins: str = "http://localhost:3000"

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    @property
    def cors_origins_list(self) -> List[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def is_supabase_configured(self) -> bool:
        return bool(self.supabase_url and self.supabase_service_role_key and "YOUR_PROJECT_REF" not in self.supabase_url)

    @property
    def is_hunter_configured(self) -> bool:
        return bool(self.hunter_api_key and "your-hunter" not in self.hunter_api_key)


@lru_cache
def get_settings() -> Settings:
    return Settings()
