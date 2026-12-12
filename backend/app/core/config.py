from pathlib import Path
from typing import Annotated, Literal

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

INSECURE_DEFAULT_JWT_SECRET_KEY = (
    "dev-only-signal-clone-secret-key-please-override-in-prod-2026"
)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "Signal Messenger Clone API"
    API_V1_PREFIX: str = "/api/v1"
    ENVIRONMENT: Literal["development", "test", "production"] = "development"

    JWT_SECRET_KEY: str = INSECURE_DEFAULT_JWT_SECRET_KEY
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 30
    REFRESH_COOKIE_NAME: str = "signal_refresh_token"

    OTP_EXPIRE_SECONDS: int = 300
    OTP_MAX_ATTEMPTS: int = 5
    SHOW_DEV_OTP: bool = False

    DATABASE_URL: str = "sqlite+aiosqlite:///./data/signal.db"
    UPLOAD_DIR: Path = Path("./uploads")
    MAX_UPLOAD_MB: int = 25

    CORS_ORIGINS: Annotated[list[str], NoDecode] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://192.168.29.180:3000",
    ]

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: str | list[str]) -> list[str]:
        if isinstance(value, str):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value

    @model_validator(mode="after")
    def require_production_jwt_secret(self) -> "Settings":
        if self.ENVIRONMENT == "production" and (
            self.JWT_SECRET_KEY == INSECURE_DEFAULT_JWT_SECRET_KEY
            or len(self.JWT_SECRET_KEY.encode("utf-8")) < 32
        ):
            raise ValueError(
                "Production requires a non-default JWT_SECRET_KEY of at least 32 bytes."
            )
        return self

    @property
    def is_development(self) -> bool:
        return self.ENVIRONMENT == "development"

    @property
    def max_upload_bytes(self) -> int:
        return self.MAX_UPLOAD_MB * 1024 * 1024


settings = Settings()
