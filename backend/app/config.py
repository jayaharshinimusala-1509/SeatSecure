from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    database_url: str = "sqlite:///./seatsecure.db"
    secret_key: str = "dev-only-change-me"
    access_token_minutes: int = 1440
    frontend_origins: str = "http://localhost:5173"
    hold_ttl_seconds: int = 120
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

settings = Settings()
