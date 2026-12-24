import pytest
from pydantic import ValidationError

from app.config import Settings


def test_rejects_a_short_key_without_printing_it(monkeypatch):
    monkeypatch.setenv("INSIGHTS_API_KEY", "too-short")

    with pytest.raises(ValidationError) as error:
        Settings()

    assert "insights_api_key" in str(error.value).lower()
    assert "too-short" not in str(error.value)
