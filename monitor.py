"""Compare what users send to the API with the training data (PSI drift score)."""
import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

LOG_PATH = Path("logs/predictions.jsonl")
WATCH = ["Gr Liv Area", "Overall Qual", "Year Built"]


def psi(train, live, bins=10):
    """Population Stability Index: under 0.1 stable, over 0.25 large change."""
    edges = np.unique(np.quantile(train, np.linspace(0, 1, bins + 1)))[1:-1]

    def share(values):
        counts = np.bincount(np.searchsorted(edges, values), minlength=len(edges) + 1)
        return np.clip(counts / len(values), 1e-4, None)

    expected, actual = share(train), share(live)
    return float(np.sum((actual - expected) * np.log(actual / expected)))


def main():
    if not LOG_PATH.exists():
        print("No predictions logged yet.")
        return
    reference = joblib.load("model.joblib")["reference"]
    live = pd.DataFrame(json.loads(line)["input"] for line in LOG_PATH.read_text().splitlines())
    if len(live) < 100:
        print(f"Only {len(live)} requests; need at least 100 for a reliable score.")
        return
    for column in WATCH:
        if column not in live:
            continue
        values = pd.to_numeric(live[column], errors="coerce").dropna()
        if len(values) < 100:
            continue
        score = psi(reference[column].dropna(), values)
        print(f"{column}: PSI={score:.2f} {'DRIFT' if score > 0.25 else 'ok'}")


if __name__ == "__main__":
    main()
