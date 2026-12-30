from fastapi.testclient import TestClient

from app import app

client = TestClient(app)
HOUSE = {"Overall Qual": 7, "Gr Liv Area": 1710, "Year Built": 2003,
         "Garage Cars": 2, "Total Bsmt SF": 856, "Neighborhood": "CollgCr"}


def test_predict():
    r = client.post("/predict", json=HOUSE)
    assert r.status_code == 200
    data = r.json()
    assert 50_000 < data["predicted_price"] < 600_000
    assert len(data["contributions"]) == len(HOUSE)
    assert len(data["comparables"]) == 4
    assert data["market"]["name"] == "CollgCr"


def test_options():
    assert "CollgCr" in client.get("/options").json()["neighborhoods"]


def test_rejects_bad_input():
    assert client.post("/predict", json={}).status_code == 422
    assert client.post("/predict", json={**HOUSE, "typo": 1}).status_code == 422
    assert client.post("/predict", json={**HOUSE, "Gr Liv Area": 6000}).status_code == 422
    assert client.post("/predict", json={**HOUSE, "Year Built": "abc"}).status_code == 422
