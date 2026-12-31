# House Price Prediction

Predicts house sale prices (Ames Housing data): training, model selection,
experiment tracking (MLflow), REST API (FastAPI), tests and Docker.

## Run (Python 3.13)

    pip install -r requirements.txt
    python eda.py                   # data summary and plots in reports/
    python train.py                 # validates, compares 3 models, tunes the best, saves model.joblib
    pytest -q                       # tests the API
    uvicorn app:app --reload        # docs at http://127.0.0.1:8000/docs
    mlflow ui --backend-store-uri sqlite:///mlflow.db

## Frontend (React, needs Node 22)

    cd frontend
    npm ci
    npm run build        # then start uvicorn and open http://127.0.0.1:8000

For live reload while editing, keep uvicorn running and use `npm run dev`.

## Predict

    curl -X POST http://127.0.0.1:8000/predict -H "Content-Type: application/json" \
      -d '{"Overall Qual": 7, "Gr Liv Area": 1710, "Year Built": 2003, "Neighborhood": "CollgCr"}'

## Results

Dataset: `data/AmesHousing.csv` (2,930 rows, 82 columns; filtered to houses with `Gr Liv Area <= 4000` sq ft).  
Target transform: `log1p(SalePrice)` via `TransformedTargetRegressor` (evaluated in USD).

| Model | 5-Fold CV RMSE (USD) | Notes |
| --- | ---: | --- |
| **Ridge (tuned, `alpha=30`)** | **20,165** | Selected best model |
| Ridge (baseline, `alpha=10`) | 20,225 | Default candidate |
| HistGradientBoosting | 22,597 | Default candidate |
| RandomForest (300 trees) | 24,321 | Default candidate |

Held-out test metrics (20% split, tuned Ridge):

| Metric | Value |
| --- | ---: |
| **Test R²** | **0.9583** |
| **Test RMSE** | **$17,224** |
| **Test MAE** | **$11,655** |

Tests: `7 passed` (`pytest -q`).

## Live demo & screenshot

- **Live app:** https://house-price-api-veau.onrender.com (API docs: https://house-price-api-veau.onrender.com/docs)
  - Note: Hosted on Render's free tier, so the first request after inactivity may take ~50 seconds to wake up.
- **Screenshot:** 
<img width="1857" height="971" alt="image" src="https://github.com/user-attachments/assets/dc94e0ec-d2be-4917-a67d-a22080801b34" />


## Scope

The model covers houses up to 4000 sq ft living area. The API rejects larger ones. Fields you do not send are filled with typical values,
so predictions from a few fields are much less accurate than from all of them.

## Monitoring

The API logs requests to logs/predictions.jsonl. After 100 or more, run `python monitor.py`.

## CI, retraining, deployment

- .github/workflows/ci.yml: train, test and Docker build on every push
- .github/workflows/retrain.yml: monthly retrain (uploads the model, does not deploy it)
- render.yaml: deploy the Docker image on Render

## Docker

    docker build -t house-price . && docker run -p 8000:8000 house-price
