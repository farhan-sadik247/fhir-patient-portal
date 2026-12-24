from io import BytesIO

import pdfplumber

MAX_PAGES = 20


class UnreadableReport(Exception):
    """We can't get text out of this file. The message is safe to show."""


def extract_text(pdf: bytes) -> str:
    """The text of all pages of a PDF."""
    try:
        with pdfplumber.open(BytesIO(pdf)) as document:
            page_count = len(document.pages)
            if page_count <= MAX_PAGES:
                text = "\n".join(page.extract_text() or "" for page in document.pages)
    # A damaged or locked PDF can fail in many ways inside the library. For
    # us they all mean the same: this file can't be read.
    except Exception as error:
        raise UnreadableReport("The PDF is damaged or has a password") from error

    if page_count > MAX_PAGES:
        raise UnreadableReport(f"The PDF has more than {MAX_PAGES} pages")
    if not text.strip():
        raise UnreadableReport("The PDF has no text. Is it a scan or a photo?")
    return text
