import { useCallback, useEffect, useMemo, useRef, useState } from "react";

const QUALITY_LABELS = {
  1: "Very Poor",
  2: "Poor",
  3: "Fair",
  4: "Below Avg",
  5: "Average",
  6: "Above Avg",
  7: "Good",
  8: "Very Good",
  9: "Excellent",
  10: "Luxury",
};

const FIELDS = [
  { name: "Gr Liv Area", label: "Living area", unit: "sq ft", min: 1, max: 4000, step: 10, required: true },
  { name: "Year Built", label: "Year built", unit: "yr", min: 1870, max: 2010, step: 1 },
  { name: "Total Bsmt SF", label: "Basement area", unit: "sq ft", min: 0, max: 4000, step: 10 },
  { name: "Garage Cars", label: "Garage capacity", unit: "cars", min: 0, max: 5, step: 1 },
  { name: "Full Bath", label: "Full bathrooms", unit: "baths", min: 0, max: 4, step: 1 },
];

const PRESETS = [
  {
    id: "starter",
    label: "Starter Home",
    values: { "Overall Qual": 5, "Gr Liv Area": 1050, "Year Built": 1968, "Total Bsmt SF": 720, "Garage Cars": 1, "Full Bath": 1 },
    neighborhood: "Edwards",
  },
  {
    id: "family",
    label: "Family Home",
    values: { "Overall Qual": 7, "Gr Liv Area": 1710, "Year Built": 2003, "Total Bsmt SF": 856, "Garage Cars": 2, "Full Bath": 2 },
    neighborhood: "CollgCr",
  },
  {
    id: "luxury",
    label: "Modern Luxury",
    values: { "Overall Qual": 9, "Gr Liv Area": 2850, "Year Built": 2009, "Total Bsmt SF": 1650, "Garage Cars": 3, "Full Bath": 3 },
    neighborhood: "NridgHt",
  },
];

const TEST_MAE = 11655;
const DATASET_YEAR = 2010;

function formatCurrency(value) {
  return "$" + Math.round(value).toLocaleString("en-US");
}

function formatCompact(value) {
  return "$" + (value / 1000).toFixed(1) + "k";
}

function HouseIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" />
      <path d="M9.5 21v-6a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v6" />
    </svg>
  );
}

function SparkIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3L12 3z" />
    </svg>
  );
}

export default function App() {
  const defaultPreset = PRESETS[1];
  const [values, setValues] = useState(defaultPreset.values);
  const [neighborhood, setNeighborhood] = useState(defaultPreset.neighborhood);
  const [activePreset, setActivePreset] = useState(defaultPreset.id);
  const [neighborhoods, setNeighborhoods] = useState([]);
  const [result, setResult] = useState(null);
  const [lastSnapshot, setLastSnapshot] = useState(null);
  const [history, setHistory] = useState([]);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const didAutoRun = useRef(false);

  const runPrediction = useCallback(async (targetValues, targetNeighborhood) => {
    setError("");
    setLoading(true);

    const house = {};
    for (const [name, value] of Object.entries(targetValues)) {
      if (value !== "" && value !== null && value !== undefined) {
        house[name] = Number(value);
      }
    }
    if (targetNeighborhood) house["Neighborhood"] = targetNeighborhood;

    try {
      const response = await fetch("/predict", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(house),
      });
      if (!response.ok) {
        let msg = "Please check the property values and try again.";
        try {
          const detail = await response.json();
          if (typeof detail?.detail === "string") msg = detail.detail;
        } catch {
          // keep generic message
        }
        throw new Error(msg);
      }
      const data = await response.json();
      setResult(data);
      setStale(false);

      const snapshot = {
        id: Date.now() + Math.random(),
        price: data.predicted_price,
        fieldsDefaulted: data.fields_defaulted,
        values: { ...targetValues },
        neighborhood: targetNeighborhood,
      };
      setLastSnapshot(snapshot);
      setHistory((prev) => {
        const key = `${targetNeighborhood}|${targetValues["Overall Qual"]}|${targetValues["Gr Liv Area"]}|${targetValues["Year Built"]}|${targetValues["Total Bsmt SF"]}|${targetValues["Garage Cars"]}|${targetValues["Full Bath"]}`;
        const filtered = prev.filter((item) => item.key !== key);
        return [{ ...snapshot, key }, ...filtered].slice(0, 5);
      });
    } catch (e) {
      setError(e.message || "Could not reach the prediction API.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetch("/options")
      .then((r) => {
        if (!r.ok) throw new Error("API unavailable");
        return r.json();
      })
      .then((data) => {
        setNeighborhoods(data.neighborhoods || []);
        if (!didAutoRun.current) {
          didAutoRun.current = true;
          runPrediction(defaultPreset.values, defaultPreset.neighborhood);
        }
      })
      .catch(() => setError("Could not reach the API. Please try again in a moment."));
  }, [runPrediction, defaultPreset]);

  function handleFieldChange(name, rawValue) {
    setValues((prev) => ({ ...prev, [name]: rawValue }));
    setActivePreset("");
    if (result) setStale(true);
  }

  function handleNeighborhoodChange(next) {
    setNeighborhood(next);
    setActivePreset("");
    if (result) setStale(true);
  }

  function applyPreset(preset) {
    setValues(preset.values);
    setNeighborhood(preset.neighborhood);
    setActivePreset(preset.id);
    runPrediction(preset.values, preset.neighborhood);
  }

  function restoreHistory(entry) {
    setValues(entry.values);
    setNeighborhood(entry.neighborhood);
    setActivePreset("");
    setResult({ predicted_price: entry.price, fields_defaulted: entry.fieldsDefaulted });
    setLastSnapshot(entry);
    setStale(false);
    setError("");
  }

  function handleSubmit(event) {
    event.preventDefault();
    runPrediction(values, neighborhood);
  }

  const quality = Number(values["Overall Qual"]) || 1;
  const maxHistoryPrice = useMemo(
    () => Math.max(...history.map((h) => h.price), 1),
    [history]
  );

  const derived = useMemo(() => {
    if (!result || !lastSnapshot) return null;
    const area = Number(lastSnapshot.values["Gr Liv Area"]) || 0;
    const yearBuilt = Number(lastSnapshot.values["Year Built"]);
    const perSqFt = area > 0 ? result.predicted_price / area : null;
    const low = Math.max(0, result.predicted_price - TEST_MAE);
    const high = result.predicted_price + TEST_MAE;
    const age = Number.isFinite(yearBuilt) && yearBuilt > 0 ? Math.max(0, DATASET_YEAR - yearBuilt) : null;
    return { perSqFt, low, high, age };
  }, [result, lastSnapshot]);

  const neighborhoodOptions = useMemo(() => {
    if (neighborhood && !neighborhoods.includes(neighborhood)) {
      return [neighborhood, ...neighborhoods];
    }
    return neighborhoods;
  }, [neighborhood, neighborhoods]);

  const sliderPct = ((quality - 1) / 9) * 100;

  return (
    <div className="page">
      <header className="topbar">
        <div className="brand">
          <div className="brand-icon">
            <HouseIcon />
          </div>
          <div>
            <h1>House Price Predictor</h1>
            <p className="subtitle">Ames, Iowa residential valuation &middot; 2006&ndash;2010 sales</p>
          </div>
        </div>
        <div className="header-badges">
          <span className="pill pill-live">
            <span className="dot" aria-hidden="true" />
            Ridge Model &middot; R&sup2; 0.96
          </span>
        </div>
      </header>

      <main className="dashboard">
        <section className="card form-card" aria-labelledby="property-heading">
          <div className="card-header">
            <div>
              <h2 id="property-heading">Property details</h2>
              <p className="card-desc">Adjust key features or pick a sample home to estimate market value.</p>
            </div>
          </div>

          <div className="presets" role="group" aria-label="Sample homes">
            {PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`preset-chip ${activePreset === preset.id ? "active" : ""}`}
                onClick={() => applyPreset(preset)}
                disabled={loading}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="form-grid">
            <div className="field-full quality-box">
              <div className="quality-header">
                <label htmlFor="overall-qual">Overall quality</label>
                <span className="quality-badge">
                  <strong>{quality}/10</strong> &middot; {QUALITY_LABELS[quality] || "Custom"}
                </span>
              </div>
              <input
                id="overall-qual"
                type="range"
                min="1"
                max="10"
                step="1"
                value={quality}
                style={{ "--fill": `${sliderPct}%` }}
                onChange={(e) => handleFieldChange("Overall Qual", Number(e.target.value))}
                className="slider"
              />
              <div className="slider-scale" aria-hidden="true">
                <span>1 Poor</span>
                <span>5 Average</span>
                <span>10 Luxury</span>
              </div>
            </div>

            {FIELDS.map((f) => (
              <label key={f.name} className="field">
                <span className="field-label">{f.label}</span>
                <div className="input-wrap">
                  <input
                    type="number"
                    min={f.min}
                    max={f.max}
                    step={f.step}
                    required={f.required}
                    value={values[f.name]}
                    onChange={(e) => handleFieldChange(f.name, e.target.value)}
                  />
                  <span className="input-unit">{f.unit}</span>
                </div>
              </label>
            ))}

            <label className="field">
              <span className="field-label">Neighborhood</span>
              <select
                value={neighborhood}
                onChange={(e) => handleNeighborhoodChange(e.target.value)}
              >
                <option value="">Typical (unspecified)</option>
                {neighborhoodOptions.map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </label>

            {error && (
              <p className="error field-full" role="alert">
                {error}
              </p>
            )}

            <button type="submit" className="btn-primary field-full" disabled={loading}>
              {loading ? (
                <>
                  <span className="spinner" aria-hidden="true" />
                  Calculating estimate...
                </>
              ) : (
                <>
                  <SparkIcon />
                  {stale ? "Update price estimate" : "Predict price"}
                </>
              )}
            </button>
          </form>
        </section>

        <aside className="results-column">
          <section className={`hero-card ${stale ? "is-stale" : ""}`} aria-live="polite">
            <div className="hero-top">
              <span className="hero-eyebrow">Estimated market value</span>
              {stale && <span className="stale-tag">Inputs changed</span>}
            </div>

            {result ? (
              <>
                <div className="hero-price">{formatCurrency(result.predicted_price)}</div>
                {lastSnapshot && (
                  <p className="hero-meta">
                    {lastSnapshot.neighborhood || "Typical neighborhood"} &middot;{" "}
                    {Number(lastSnapshot.values["Gr Liv Area"]).toLocaleString("en-US")} sq ft &middot;{" "}
                    Quality {lastSnapshot.values["Overall Qual"]}/10
                  </p>
                )}

                {derived && (
                  <div className="hero-stats">
                    <div className="hero-stat">
                      <span className="stat-label">Price / sq ft</span>
                      <span className="stat-value">
                        {derived.perSqFt ? `$${Math.round(derived.perSqFt)}` : "—"}
                      </span>
                    </div>
                    <div className="hero-stat">
                      <span className="stat-label">Typical range (&plusmn;MAE)</span>
                      <span className="stat-value">
                        {formatCompact(derived.low)} &ndash; {formatCompact(derived.high)}
                      </span>
                    </div>
                    <div className="hero-stat">
                      <span className="stat-label">Age (2010 base)</span>
                      <span className="stat-value">
                        {derived.age !== null ? `${derived.age} yrs` : "—"}
                      </span>
                    </div>
                  </div>
                )}

                <p className="hero-footnote">
                  Estimate uses your inputs plus typical training values for {result.fields_defaulted} remaining features.
                </p>
              </>
            ) : (
              <div className="hero-empty">
                <div className="hero-price">&mdash;</div>
                <p className="hero-meta">
                  {loading ? "Loading valuation model..." : "Enter property details and click Predict price."}
                </p>
              </div>
            )}
          </section>

          <section className="card metrics-card" aria-label="Model performance">
            <div className="metrics-grid">
              <div className="metric">
                <span className="metric-value">0.958</span>
                <span className="metric-label">Test R&sup2;</span>
              </div>
              <div className="metric">
                <span className="metric-value">$17.2k</span>
                <span className="metric-label">Test RMSE</span>
              </div>
              <div className="metric">
                <span className="metric-value">$11.7k</span>
                <span className="metric-label">Test MAE</span>
              </div>
              <div className="metric">
                <span className="metric-value">2,930</span>
                <span className="metric-label">Home sales</span>
              </div>
            </div>
            <p className="scope-note">
              Trained on Ames Housing data (living area &le; 4,000 sq ft). Predictions are educational estimates, not formal appraisals.
            </p>
          </section>

          {history.length > 0 && (
            <section className="card history-card" aria-labelledby="history-heading">
              <div className="history-header">
                <h2 id="history-heading">Recent comparisons</h2>
                <span className="history-hint">Click to load</span>
              </div>
              <ul className="history-list">
                {history.map((item) => {
                  const pct = Math.max(8, Math.round((item.price / maxHistoryPrice) * 100));
                  const isCurrent = lastSnapshot && item.id === lastSnapshot.id && !stale;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        className={`history-item ${isCurrent ? "current" : ""}`}
                        onClick={() => restoreHistory(item)}
                      >
                        <div className="history-row">
                          <span className="history-title">
                            {item.neighborhood || "Typical"} &middot; Q{item.values["Overall Qual"]} &middot;{" "}
                            {Number(item.values["Gr Liv Area"]).toLocaleString("en-US")} sf
                          </span>
                          <span className="history-price">{formatCurrency(item.price)}</span>
                        </div>
                        <div className="history-bar-track" aria-hidden="true">
                          <div className="history-bar-fill" style={{ width: `${pct}%` }} />
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </aside>
      </main>
    </div>
  );
}
