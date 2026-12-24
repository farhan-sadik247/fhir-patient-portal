import pytest


@pytest.mark.parametrize("headers", [{}, {"X-API-Key": "wrong"}, {"X-API-Key": ""}])
def test_missing_or_wrong_key_is_401(client, headers):
    # No file either: the key is checked before the body is.
    response = client.post("/parse/lab-report", headers=headers)

    assert response.status_code == 401
    assert response.json() == {"detail": "Missing or wrong API key"}


def test_right_key_gets_past_the_check(client, auth):
    # 422: let in, but the file and the patientId are missing.
    assert client.post("/parse/lab-report", headers=auth).status_code == 422
