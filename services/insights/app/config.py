from functools import lru_cache
from pathlib import Path

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

ENV_FILE = Path(__file__).resolve().parent.parent / ".env"


class Settings(BaseSettings):
    """The environment variables, checked when the service starts."""

    model_config = SettingsConfigDict(
        env_file=ENV_FILE,
        env_file_encoding="utf-8",
        extra="ignore",
        # Without this, the error for a bad key would print the key.
        hide_input_in_errors=True,
    )

    # Read from INSIGHTS_API_KEY. SecretStr prints as ********** in logs.
    insights_api_key: SecretStr = Field(min_length=32)


@lru_cache
def get_settings() -> Settings:
    """Read the environment once, then reuse the result."""
    return Settings()
