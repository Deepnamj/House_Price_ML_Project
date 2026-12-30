from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

OUT = Path("reports")


def main():
    OUT.mkdir(exist_ok=True)
    df = pd.read_csv("data/AmesHousing.csv")
    print("Shape:", df.shape)

    missing = df.isna().mean().mul(100).sort_values(ascending=False)
    print("\nMost missing (%):\n", missing.head(10).round(1))

    corr = df.corr(numeric_only=True)["SalePrice"].drop("SalePrice")
    top = corr.abs().sort_values(ascending=False).head(10).index
    print("\nStrongest links with price:\n", corr[top].round(2))

    fig, axes = plt.subplots(1, 2, figsize=(10, 4))
    axes[0].hist(df["SalePrice"], bins=50)
    axes[0].set_title("SalePrice (skewed)")
    axes[1].hist(np.log1p(df["SalePrice"]), bins=50)
    axes[1].set_title("log(SalePrice)")
    fig.tight_layout()
    fig.savefig(OUT / "price_distribution.png")

    fig, ax = plt.subplots(figsize=(6, 4))
    ax.scatter(df["Gr Liv Area"], df["SalePrice"], s=6)
    ax.set_xlabel("Gr Liv Area")
    ax.set_ylabel("SalePrice")
    fig.tight_layout()
    fig.savefig(OUT / "area_vs_price.png")
    print(f"\nPlots saved in {OUT}/")


if __name__ == "__main__":
    main()
