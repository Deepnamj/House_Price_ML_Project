import numpy as np
import pandas as pd
import pandera.pandas as pa
import pytest

from features import add_features, in_scope
from monitor import psi
from validate import validate


def test_features():
    row = pd.DataFrame([{
        "Yr Sold": 2010, "Year Built": 2000, "Year Remod/Add": 2005,
        "Total Bsmt SF": 800, "1st Flr SF": 900, "2nd Flr SF": 500,
        "Full Bath": 2, "Bsmt Full Bath": 1, "Half Bath": 1, "Bsmt Half Bath": 0,
    }])
    out = add_features(row).iloc[0]
    assert (out["House Age"], out["Total SF"], out["Total Bath"]) == (10, 2200, 3.5)


def test_large_houses_out_of_scope():
    assert len(in_scope(pd.DataFrame({"Gr Liv Area": [1500, 5000]}))) == 1


def test_validation_rejects_bad_price():
    df = pd.read_csv("data/AmesHousing.csv")
    df.loc[0, "SalePrice"] = -1
    with pytest.raises(pa.errors.SchemaErrors):
        validate(df)


def test_psi_detects_shift():
    rng = np.random.default_rng(0)
    base = rng.normal(0, 1, 2000)
    assert psi(base, rng.normal(0, 1, 2000)) < 0.1
    assert psi(base, rng.normal(2, 1, 2000)) > 0.25
