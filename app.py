import json
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles

from features import MAX_AREA

bundle = joblib.load("model.joblib")
NUMERIC, CATEGORICAL = bundle["numeric"], bundle["categorical"]
REQUIRED = {"Overall Qual", "Gr Liv Area"}
LOG_PATH = Path("logs/predictions.jsonl")

app = FastAPI(title="House Price Predictor")


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/options")
def options():
    """Choices for the frontend dropdown."""
    return {"neighborhoods": bundle["neighborhoods"]}


@app.post("/predict")
def predict(house: dict):
    unknown = set(house) - set(NUMERIC) - set(CATEGORICAL)
    missing = {f for f in REQUIRED if house.get(f) is None}
    if unknown or missing:
        raise HTTPException(422, {"unknown": sorted(unknown), "missing": sorted(missing)})

    # Fields that are not sent get a typical value from the training data
    sent = {k: v for k, v in house.items() if v is not None}
    df = pd.DataFrame([bundle["defaults"] | sent]).reindex(columns=NUMERIC + CATEGORICAL)
    try:
        df[NUMERIC] = df[NUMERIC].apply(pd.to_numeric)
    except (ValueError, TypeError):
        raise HTTPException(422, "Numeric features must be numbers")
    if not 0 < df["Gr Liv Area"].iloc[0] <= MAX_AREA:
        raise HTTPException(422, f"Gr Liv Area must be between 1 and {MAX_AREA} sq ft")
    df[CATEGORICAL] = df[CATEGORICAL].astype(object).where(df[CATEGORICAL].notna(), np.nan)

    price = round(float(bundle["model"].predict(df)[0]), 2)

    # Keep a record of requests so monitor.py can check for drift
    LOG_PATH.parent.mkdir(exist_ok=True)
    with LOG_PATH.open("a") as f:
        record = {"time": datetime.now(timezone.utc).isoformat(), "input": house, "price": price}
        f.write(json.dumps(record) + "\n")

    return {"predicted_price": price,
            "fields_defaulted": len(NUMERIC) + len(CATEGORICAL) - len(sent)}


# Serve the built React app. Keep this last so the API routes above take priority.
FRONTEND = Path("frontend/dist")
if FRONTEND.exists():
    app.mount("/", StaticFiles(directory=FRONTEND, html=True), name="frontend")
