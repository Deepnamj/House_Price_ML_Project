def add_features(df):
    """Create new columns. Runs inside the model pipeline, so training and API match."""
    df = df.copy()
    df["House Age"] = df["Yr Sold"] - df["Year Built"]
    df["Years Since Remodel"] = df["Yr Sold"] - df["Year Remod/Add"]
    df["Total SF"] = df["Total Bsmt SF"] + df["1st Flr SF"] + df["2nd Flr SF"]
    df["Total Bath"] = (df["Full Bath"] + df["Bsmt Full Bath"]
                        + 0.5 * (df["Half Bath"] + df["Bsmt Half Bath"]))
    return df


NEW_FEATURES = ["House Age", "Years Since Remodel", "Total SF", "Total Bath"]


MAX_AREA = 4000  # sq ft. The model is only meant for houses up to this size


def in_scope(df):
    """Keep houses the model is meant for. A fixed rule, so safe before the split."""
    return df[df["Gr Liv Area"] <= MAX_AREA]
