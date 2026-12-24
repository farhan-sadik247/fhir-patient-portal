"""Shared test setup. pytest loads this file by itself, before the tests."""

import os

API_KEY = "test-key-that-is-at-least-32-characters-long"
# Before importing the app, which checks its variables at once. A real
# environment variable wins over .env, so the tests never need that file.
os.environ["INSIGHTS_API_KEY"] = API_KEY

from collections.abc import Callable  # noqa: E402
from pathlib import Path  # noqa: E402

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from fpdf import FPDF  # noqa: E402

from app.main import app  # noqa: E402

FIXTURES = Path(__file__).parent / "fixtures"


@pytest.fixture
def client() -> TestClient:
    """Calls the app without starting a server, like supertest."""
    return TestClient(app)


@pytest.fixture
def auth() -> dict[str, str]:
    return {"X-API-Key": API_KEY}


@pytest.fixture
def read_report() -> Callable[[str], str]:
    """The text of a fake report."""
    return lambda name: (FIXTURES / name).read_text(encoding="utf-8")


@pytest.fixture
def make_pdf() -> Callable[[str], bytes]:
    """Turns text into a real PDF, one line of text per line."""

    def make(text: str) -> bytes:
        pdf = FPDF()
        pdf.add_page()
        pdf.set_font("Helvetica", size=11)
        for line in text.splitlines():
            pdf.cell(0, 6, text=line, new_x="LMARGIN", new_y="NEXT")
        return bytes(pdf.output())

    return make
