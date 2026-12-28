from functools import lru_cache

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=("../.env", ".env"), extra="ignore")

    database_url: str
    # Without a key, nobody can send readings.
    ingest_api_key: str | None = Field(default=None, min_length=16)
    replay_on_visit: bool = False
    web_origin: str = "http://localhost:5174"
    tariff_idr_per_kwh: float | None = Field(default=None, gt=0)

    @field_validator("tariff_idr_per_kwh", mode="before")
    @classmethod
    def empty_means_unset(cls, value: object) -> object:
        return None if value == "" else value


@lru_cache
def get_settings() -> Settings:
    return Settings()
