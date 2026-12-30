import json
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles

from features import MAX_AREA, in_scope

bundle = joblib.load("model.joblib")
NUMERIC, CATEGORICAL = bundle["numeric"], bundle["categorical"]
ALL_COLS = NUMERIC + CATEGORICAL
DEFAULTS = bundle["defaults"]
REQUIRED = {"Overall Qual", "Gr Liv Area"}
LOG_PATH = Path("logs/predictions.jsonl")
DATA_PATH = Path("data/AmesHousing.csv")

# Columns exposed as helpful defaults/placeholders in the UI
UI_DEFAULT_FIELDS = [
    "Overall Qual",
    "Gr Liv Area",
    "Year Built",
    "Total Bsmt SF",
    "Garage Cars",
    "Full Bath",
    "Overall Cond",
    "Year Remod/Add",
    "Lot Area",
    "1st Flr SF",
    "2nd Flr SF",
    "Half Bath",
    "Fireplaces",
    "TotRms AbvGrd",
    "Garage Area",
    "Wood Deck SF",
    "Open Porch SF",
    "Yr Sold",
]

# Weighted normalized features used to retrieve real historical comparables
COMP_WEIGHTS = {
    "Gr Liv Area": 2.4,
    "Overall Qual": 2.2,
    "Year Built": 1.3,
    "Total Bsmt SF": 1.1,
    "Garage Cars": 0.9,
    "Full Bath": 0.8,
}

# Load historical Ames sales once for comparables and neighborhood context
sales_df = in_scope(pd.read_csv(DATA_PATH)).copy()
sales_df = sales_df[sales_df["SalePrice"] > 0].reset_index(drop=True)
COMP_SCALES = {
    col: float(sales_df[col].std()) if sales_df[col].std() and not np.isnan(sales_df[col].std()) else 1.0
    for col in COMP_WEIGHTS
}
COMP_MATRIX = sales_df[list(COMP_WEIGHTS)].fillna(
    {col: float(sales_df[col].median()) for col in COMP_WEIGHTS}
)
OVERALL_MEDIAN_PRICE = round(float(sales_df["SalePrice"].median()), 0)
YEAR_MIN = int(sales_df["Yr Sold"].min())
YEAR_MAX = int(sales_df["Yr Sold"].max())

# Precompute baseline prediction (all features set to typical training defaults)
_baseline_df = pd.DataFrame([DEFAULTS]).reindex(columns=ALL_COLS)
_baseline_df[NUMERIC] = _baseline_df[NUMERIC].apply(pd.to_numeric)
_baseline_df[CATEGORICAL] = _baseline_df[CATEGORICAL].astype(object).where(_baseline_df[CATEGORICAL].notna(), np.nan)
BASELINE_PRICE = round(float(bundle["model"].predict(_baseline_df)[0]), 2)

# Precompute neighborhood summaries for market context
NEIGHBORHOOD_STATS = {}
for nb, grp in sales_df.groupby("Neighborhood"):
    prices = grp["SalePrice"]
    areas = grp["Gr Liv Area"].replace(0, np.nan)
    ppsf = (prices / areas).dropna()
    NEIGHBORHOOD_STATS[str(nb)] = {
        "name": str(nb),
        "count": int(len(grp)),
        "median_price": round(float(prices.median()), 0),
        "p25_price": round(float(prices.quantile(0.25)), 0),
        "p75_price": round(float(prices.quantile(0.75)), 0),
        "min_price": round(float(prices.min()), 0),
        "max_price": round(float(prices.max()), 0),
        "median_ppsf": round(float(ppsf.median()), 0) if len(ppsf) else None,
        "overall_median": OVERALL_MEDIAN_PRICE,
    }

ALL_MARKET_STATS = {
    "name": "All Ames",
    "count": int(len(sales_df)),
    "median_price": OVERALL_MEDIAN_PRICE,
    "p25_price": round(float(sales_df["SalePrice"].quantile(0.25)), 0),
    "p75_price": round(float(sales_df["SalePrice"].quantile(0.75)), 0),
    "min_price": round(float(sales_df["SalePrice"].min()), 0),
    "max_price": round(float(sales_df["SalePrice"].max()), 0),
    "median_ppsf": round(float((sales_df["SalePrice"] / sales_df["Gr Liv Area"].replace(0, np.nan)).dropna().median()), 0),
    "overall_median": OVERALL_MEDIAN_PRICE,
}


def _model_info():
    reg = bundle["model"].regressor_.named_steps["regressor"]
    params = reg.get_params()
    info = {
        "algorithm": type(reg).__name__,
        "alpha": params.get("alpha"),
        "feature_count": len(ALL_COLS),
        "numeric_features": len(NUMERIC),
        "categorical_features": len(CATEGORICAL),
        "training_rows": int(len(bundle["reference"])),
        "dataset_rows": int(len(sales_df)),
        "year_range": f"{YEAR_MIN}–{YEAR_MAX}",
        "max_area_sqft": MAX_AREA,
        "baseline_price": BASELINE_PRICE,
    }
    return info


def _compute_contributions(df_row, sent, full_price):
    """Exact leave-one-out USD impact vs. each feature's typical training value."""
    keys = [k for k in sent if k in ALL_COLS]
    if not keys:
        return []

    rows = []
    for k in keys:
        alt = df_row.iloc[0].to_dict()
        alt[k] = DEFAULTS[k]
        rows.append(alt)

    alt_df = pd.DataFrame(rows).reindex(columns=ALL_COLS)
    alt_df[NUMERIC] = alt_df[NUMERIC].apply(pd.to_numeric)
    alt_df[CATEGORICAL] = alt_df[CATEGORICAL].astype(object).where(alt_df[CATEGORICAL].notna(), np.nan)
    alt_preds = bundle["model"].predict(alt_df)

    contributions = []
    for k, alt_price in zip(keys, alt_preds):
        impact = round(float(full_price - alt_price), 2)
        default_val = DEFAULTS[k]
        if isinstance(default_val, (np.floating, np.integer)):
            default_val = round(float(default_val), 2)
        elif pd.isna(default_val):
            default_val = None
        else:
            default_val = str(default_val)
        contributions.append({
            "feature": k,
            "value": sent[k],
            "default_value": default_val,
            "impact": impact,
        })

    contributions.sort(key=lambda item: abs(item["impact"]), reverse=True)
    return contributions


def _find_comparables(df_row, top_k=4):
    """Return top historical Ames sales closest to the input property."""
    row = df_row.iloc[0]
    dist_sq = np.zeros(len(sales_df), dtype=float)
    total_weight = 0.0

    for col, weight in COMP_WEIGHTS.items():
        val = float(row[col]) if pd.notna(row[col]) else float(DEFAULTS[col])
        z = (COMP_MATRIX[col].to_numpy(dtype=float) - val) / COMP_SCALES[col]
        dist_sq += weight * (z ** 2)
        total_weight += weight

    # Mild preference for same neighborhood while keeping overall similarity honest
    target_nb = row.get("Neighborhood")
    same_nb = np.zeros(len(sales_df), dtype=bool)
    if pd.notna(target_nb):
        same_nb = (sales_df["Neighborhood"].astype(str) == str(target_nb)).to_numpy()
        dist_sq = dist_sq + np.where(same_nb, 0.0, 0.45)

    rmse_dist = np.sqrt(dist_sq / max(total_weight, 1e-6))
    best_idx = np.argsort(rmse_dist)[:top_k]

    comps = []
    for idx in best_idx:
        rec = sales_df.iloc[int(idx)]
        area = int(rec["Gr Liv Area"])
        price = float(rec["SalePrice"])
        similarity = round(float(100.0 / (1.0 + rmse_dist[int(idx)])), 1)
        comps.append({
            "neighborhood": str(rec["Neighborhood"]),
            "same_neighborhood": bool(same_nb[int(idx)]),
            "sale_price": round(price, 0),
            "gr_liv_area": area,
            "overall_qual": int(rec["Overall Qual"]),
            "year_built": int(rec["Year Built"]),
            "yr_sold": int(rec["Yr Sold"]),
            "garage_cars": int(rec["Garage Cars"]) if pd.notna(rec["Garage Cars"]) else 0,
            "full_bath": int(rec["Full Bath"]) if pd.notna(rec["Full Bath"]) else 0,
            "total_bsmt_sf": int(rec["Total Bsmt SF"]) if pd.notna(rec["Total Bsmt SF"]) else 0,
            "price_per_sqft": round(price / area, 0) if area > 0 else None,
            "similarity": similarity,
        })
    return comps


app = FastAPI(title="House Price Predictor")


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/options")
def options():
    """Choices, default values, and model metadata for the frontend."""
    ui_defaults = {}
    for col in UI_DEFAULT_FIELDS:
        if col in DEFAULTS:
            val = DEFAULTS[col]
            ui_defaults[col] = round(float(val), 1) if isinstance(val, (int, float, np.integer, np.floating)) else val
    return {
        "neighborhoods": bundle["neighborhoods"],
        "defaults": ui_defaults,
        "model_info": _model_info(),
        "overall_market": ALL_MARKET_STATS,
    }


@app.post("/predict")
def predict(house: dict):
    unknown = set(house) - set(NUMERIC) - set(CATEGORICAL)
    missing = {f for f in REQUIRED if house.get(f) is None}
    if unknown or missing:
        raise HTTPException(422, {"unknown": sorted(unknown), "missing": sorted(missing)})

    # Fields that are not sent get a typical value from the training data
    sent = {k: v for k, v in house.items() if v is not None}
    df = pd.DataFrame([DEFAULTS | sent]).reindex(columns=ALL_COLS)
    try:
        df[NUMERIC] = df[NUMERIC].apply(pd.to_numeric)
    except (ValueError, TypeError):
        raise HTTPException(422, "Numeric features must be numbers")
    if not 0 < df["Gr Liv Area"].iloc[0] <= MAX_AREA:
        raise HTTPException(422, f"Gr Liv Area must be between 1 and {MAX_AREA} sq ft")
    if not 1 <= df["Overall Qual"].iloc[0] <= 10:
        raise HTTPException(422, "Overall Qual must be between 1 and 10")
    if "Year Built" in sent and not 1800 <= df["Year Built"].iloc[0] <= 2100:
        raise HTTPException(422, "Year Built must be between 1800 and 2100")
    df[CATEGORICAL] = df[CATEGORICAL].astype(object).where(df[CATEGORICAL].notna(), np.nan)

    price = round(float(bundle["model"].predict(df)[0]), 2)
    contributions = _compute_contributions(df, sent, price)
    comparables = _find_comparables(df, top_k=4)
    chosen_nb = sent.get("Neighborhood")
    market = NEIGHBORHOOD_STATS.get(str(chosen_nb), ALL_MARKET_STATS) if chosen_nb else ALL_MARKET_STATS

    # Keep a record of requests so monitor.py can check for drift
    LOG_PATH.parent.mkdir(exist_ok=True)
    with LOG_PATH.open("a") as f:
        record = {"time": datetime.now(timezone.utc).isoformat(), "input": house, "price": price}
        f.write(json.dumps(record) + "\n")

    return {
        "predicted_price": price,
        "fields_defaulted": len(NUMERIC) + len(CATEGORICAL) - len(sent),
        "baseline_price": BASELINE_PRICE,
        "contributions": contributions,
        "comparables": comparables,
        "market": market,
    }


# Serve the built React app. Keep this last so the API routes above take priority.
FRONTEND = Path("frontend/dist")
if FRONTEND.exists():
    app.mount("/", StaticFiles(directory=FRONTEND, html=True), name="frontend")
