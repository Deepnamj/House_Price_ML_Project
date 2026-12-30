import json

import joblib
import mlflow
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer, TransformedTargetRegressor
from sklearn.ensemble import HistGradientBoostingRegressor, RandomForestRegressor
from sklearn.impute import SimpleImputer
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, r2_score, root_mean_squared_error
from sklearn.model_selection import RandomizedSearchCV, cross_val_score, train_test_split
from sklearn.pipeline import Pipeline, make_pipeline
from sklearn.preprocessing import FunctionTransformer, OneHotEncoder, StandardScaler

from features import NEW_FEATURES, add_features, in_scope
from validate import validate

DATA_PATH = "data/AmesHousing.csv"
MODEL_PATH = "model.joblib"
TARGET = "SalePrice"
MIN_R2 = 0.85  # quality gate: do not save a model worse than this


PARAM_GRIDS = {
    "ridge": {"alpha": [1, 3, 10, 30, 100]},
    "random_forest": {"max_features": [0.2, 0.4, 0.7, 1.0], "min_samples_leaf": [1, 2, 4]},
    "hist_gradient_boosting": {
        "learning_rate": [0.02, 0.05, 0.1],
        "max_iter": [200, 400, 700],
        "max_leaf_nodes": [15, 31, 63],
        "min_samples_leaf": [5, 10, 20],
    },
}


def load_data():
    df = in_scope(validate(pd.read_csv(DATA_PATH)))
    return df.drop(columns=[TARGET, "Order", "PID"]), df[TARGET]  # IDs are not features


def build_model(regressor, numeric, categorical):
    numeric = numeric + NEW_FEATURES
    preprocessor = ColumnTransformer([
        ("num", make_pipeline(SimpleImputer(strategy="median"), StandardScaler()), numeric),
        ("cat", make_pipeline(
            SimpleImputer(strategy="constant", fill_value="Missing"),
            OneHotEncoder(handle_unknown="ignore", sparse_output=False),
        ), categorical),
    ])
    pipeline = Pipeline([
        ("features", FunctionTransformer(add_features)),
        ("preprocessor", preprocessor),
        ("regressor", regressor),
    ])
    # Train on log(price); predictions come back in dollars automatically
    return TransformedTargetRegressor(pipeline, func=np.log1p, inverse_func=np.expm1)


def main():
    X, y = load_data()
    numeric = X.select_dtypes(include="number").columns.tolist()
    categorical = [c for c in X.columns if c not in numeric]
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)

    candidates = {
        "ridge": Ridge(alpha=10),
        "random_forest": RandomForestRegressor(n_estimators=300, random_state=42, n_jobs=-1),
        "hist_gradient_boosting": HistGradientBoostingRegressor(learning_rate=0.05, random_state=42),
    }

    mlflow.set_tracking_uri("sqlite:///mlflow.db")
    mlflow.set_experiment("house-prices")

    # Choose the model by cross-validation on the training data only
    scores = {}
    for name, regressor in candidates.items():
        cv = cross_val_score(
            build_model(regressor, numeric, categorical), X_train, y_train,
            cv=5, scoring="neg_root_mean_squared_error",
        )
        scores[name] = -cv.mean()
        with mlflow.start_run(run_name=name):
            mlflow.log_params(regressor.get_params())
            mlflow.log_metric("cv_rmse", scores[name])
        print(f"{name}: CV RMSE = {scores[name]:,.0f}")

    best = min(scores, key=scores.get)

    # Tune the winning model (still using training data only)
    search = RandomizedSearchCV(
        build_model(candidates[best], numeric, categorical),
        {f"regressor__regressor__{k}": v for k, v in PARAM_GRIDS[best].items()},
        n_iter=min(20, np.prod([len(v) for v in PARAM_GRIDS[best].values()])),
        cv=5, scoring="neg_root_mean_squared_error", random_state=42,
    )
    search.fit(X_train, y_train)
    model = search.best_estimator_
    print(f"Tuned {best}: CV RMSE = {-search.best_score_:,.0f}")
    print("Best settings:", search.best_params_)
    preds = model.predict(X_test)
    metrics = {
        "test_rmse": root_mean_squared_error(y_test, preds),
        "test_mae": mean_absolute_error(y_test, preds),
        "test_r2": r2_score(y_test, preds),
    }
    with mlflow.start_run(run_name=f"final_{best}"):
        mlflow.log_params(search.best_params_)
        mlflow.log_metrics(metrics)

    if metrics["test_r2"] < MIN_R2:
        raise SystemExit(f"Model rejected: R2 {metrics['test_r2']:.3f} is below {MIN_R2}")

    # Typical values, used by the API for fields the user does not send
    defaults = {c: X_train[c].median() for c in numeric}
    defaults |= {c: X_train[c].mode(dropna=False)[0] for c in categorical}

    joblib.dump({
        "defaults": defaults,
        "neighborhoods": sorted(X_train["Neighborhood"].unique().tolist()),
        "model": model, "numeric": numeric, "categorical": categorical,
        "reference": X_train[numeric],  # used by monitor.py
    }, MODEL_PATH)
    print(f"Best model: {best}")
    print(json.dumps(metrics, indent=2))


if __name__ == "__main__":
    main()
