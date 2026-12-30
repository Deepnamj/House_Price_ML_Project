import pandera.pandas as pa

SCHEMA = pa.DataFrameSchema(
    {
        "SalePrice": pa.Column(int, pa.Check.gt(0)),
        "Gr Liv Area": pa.Column(int, pa.Check.gt(0)),
        "Overall Qual": pa.Column(int, pa.Check.in_range(1, 10)),
        "Year Built": pa.Column(int, pa.Check.in_range(1800, 2100)),
        "Yr Sold": pa.Column(int, pa.Check.in_range(2000, 2100)),
        "PID": pa.Column(int, unique=True),
    }
)


def validate(df):
    """Raise an error listing every bad value, so bad data never reaches training."""
    return SCHEMA.validate(df, lazy=True)
