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

const CORE_DEFAULTS = {
  "Overall Qual": 7,
  "Gr Liv Area": 1710,
  "Year Built": 2003,
  "Total Bsmt SF": 856,
  "Garage Cars": 2,
  "Full Bath": 2,
};

const ADVANCED_FIELDS = [
  { name: "Overall Cond", label: "Overall condition", unit: "/10", min: 1, max: 10, step: 1, hint: "1–10" },
  { name: "Year Remod/Add", label: "Remodel year", unit: "yr", min: 1950, max: 2010, step: 1, hint: "1950–2010" },
  { name: "Lot Area", label: "Lot size", unit: "sq ft", min: 1000, max: 100000, step: 100, hint: "sq ft" },
  { name: "1st Flr SF", label: "1st floor area", unit: "sq ft", min: 200, max: 4000, step: 10, hint: "sq ft" },
  { name: "2nd Flr SF", label: "2nd floor area", unit: "sq ft", min: 0, max: 2500, step: 10, hint: "sq ft" },
  { name: "Half Bath", label: "Half bathrooms", unit: "baths", min: 0, max: 3, step: 1, hint: "0–3" },
  { name: "Fireplaces", label: "Fireplaces", unit: "qty", min: 0, max: 4, step: 1, hint: "0–4" },
  { name: "TotRms AbvGrd", label: "Rooms above grade", unit: "rms", min: 2, max: 14, step: 1, hint: "2–14" },
  { name: "Garage Area", label: "Garage area", unit: "sq ft", min: 0, max: 1600, step: 10, hint: "sq ft" },
  { name: "Wood Deck SF", label: "Wood deck", unit: "sq ft", min: 0, max: 1200, step: 10, hint: "sq ft" },
  { name: "Open Porch SF", label: "Open porch", unit: "sq ft", min: 0, max: 800, step: 10, hint: "sq ft" },
  { name: "Yr Sold", label: "Sale year", unit: "yr", min: 2006, max: 2010, step: 1, hint: "2006–2010" },
];

const FEATURE_LABELS = {
  "Overall Qual": "Overall quality",
  "Gr Liv Area": "Living area",
  "Year Built": "Year built",
  "Total Bsmt SF": "Basement area",
  "Garage Cars": "Garage capacity",
  "Full Bath": "Full bathrooms",
  Neighborhood: "Neighborhood",
  "Overall Cond": "Condition",
  "Year Remod/Add": "Remodel year",
  "Lot Area": "Lot size",
  "1st Flr SF": "1st floor area",
  "2nd Flr SF": "2nd floor area",
  "Half Bath": "Half bathrooms",
  Fireplaces: "Fireplaces",
  "TotRms AbvGrd": "Rooms above grade",
  "Garage Area": "Garage area",
  "Wood Deck SF": "Wood deck",
  "Open Porch SF": "Open porch",
  "Yr Sold": "Sale year",
};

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
    values: { ...CORE_DEFAULTS },
    neighborhood: "CollgCr",
  },
  {
    id: "luxury",
    label: "Modern Luxury",
    values: { "Overall Qual": 9, "Gr Liv Area": 2850, "Year Built": 2009, "Total Bsmt SF": 1650, "Garage Cars": 3, "Full Bath": 3 },
    neighborhood: "NridgHt",
  },
];

const METRICS_META = [
  {
    label: "Test R²",
    value: "0.958",
    tip: "Model-level fit on the held-out 20% test split (explains ~95.8% of price variance overall). Not the probability that any single house estimate is exact.",
  },
  {
    label: "Test RMSE",
    value: "$17.2k",
    tip: "Root Mean Squared Error on the test split. Penalizes larger prediction errors more heavily than MAE.",
  },
  {
    label: "Test MAE",
    value: "$11.7k",
    tip: "Mean Absolute Error on the test split: the average absolute dollar gap between predicted and actual sale prices.",
  },
  {
    label: "Home sales",
    value: "2,930",
    tip: "Total Ames Housing sales (2006–2010) before filtering out outliers above 4,000 sq ft living area.",
  },
];

const TEST_MAE = 11655;
const SAVED_KEY = "house_price_saved_v1";
const THEME_KEY = "house_price_theme_v1";

function fmtUsd(value) {
  return "$" + Math.round(value).toLocaleString("en-US");
}

function fmtSignedUsd(value) {
  const abs = fmtUsd(Math.abs(value));
  if (Math.abs(value) < 1) return "$0";
  return value > 0 ? `+${abs}` : `−${abs}`;
}

function fmtCompact(value) {
  if (Math.abs(value) >= 1000) {
    return "$" + (value / 1000).toFixed(1) + "k";
  }
  return fmtUsd(value);
}

function fmtFeatureValue(name, val) {
  if (val === null || val === undefined || val === "") return "—";
  if (name === "Neighborhood") return String(val);
  const num = Number(val);
  if (!Number.isFinite(num)) return String(val);
  if (name === "Year Built" || name === "Year Remod/Add" || name === "Yr Sold") return String(Math.round(num));
  if (name.includes("SF") || name.includes("Area")) return `${Math.round(num).toLocaleString("en-US")} sf`;
  if (name === "Overall Qual" || name === "Overall Cond") return `${Math.round(num)}/10`;
  return Number.isInteger(num) ? String(num) : num.toFixed(1);
}

/* Inline icons — zero extra dependencies */
const Icon = {
  House: () => (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" />
      <path d="M9.5 21v-6a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v6" />
    </svg>
  ),
  Layers: () => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z" />
      <path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65" />
      <path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65" />
    </svg>
  ),
  MapPin: () => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  ),
  Sliders: () => (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <line x1="4" x2="20" y1="6" y2="6" />
      <line x1="4" x2="20" y1="12" y2="12" />
      <line x1="4" x2="20" y1="18" y2="18" />
      <circle cx="9" cy="6" r="2" fill="currentColor" />
      <circle cx="15" cy="12" r="2" fill="currentColor" />
      <circle cx="11" cy="18" r="2" fill="currentColor" />
    </svg>
  ),
  Bookmark: ({ filled }) => (
    <svg width="15" height="15" viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z" />
    </svg>
  ),
  Printer: () => (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
      <path d="M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6" />
      <rect x="6" y="14" width="12" height="8" rx="1" />
    </svg>
  ),
  Rotate: () => (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
    </svg>
  ),
  Sun: () => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
    </svg>
  ),
  Moon: () => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
    </svg>
  ),
  Chevron: ({ open }) => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ transform: open ? "rotate(180deg)" : "rotate(0deg)", transition: "transform 0.18s ease" }}>
      <path d="m6 9 6 6 6-6" />
    </svg>
  ),
  Spark: () => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3L12 3z" />
    </svg>
  ),
  Trash: () => (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    </svg>
  ),
  Chart: () => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <line x1="12" x2="12" y1="20" y2="10" />
      <line x1="18" x2="18" y1="20" y2="4" />
      <line x1="6" x2="6" y1="20" y2="16" />
    </svg>
  ),
  Info: () => (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <path d="M12 16v-4M12 8h.01" />
    </svg>
  ),
};

export default function App() {
  const defaultPreset = PRESETS[1];
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem(THEME_KEY) || "light";
    } catch {
      return "light";
    }
  });
  const [values, setValues] = useState({ ...CORE_DEFAULTS });
  const [advanced, setAdvanced] = useState({});
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [neighborhood, setNeighborhood] = useState(defaultPreset.neighborhood);
  const [activePreset, setActivePreset] = useState(defaultPreset.id);

  const [neighborhoods, setNeighborhoods] = useState([]);
  const [apiDefaults, setApiDefaults] = useState({});
  const [modelInfo, setModelInfo] = useState(null);

  const [result, setResult] = useState(null);
  const [lastSnapshot, setLastSnapshot] = useState(null);
  const [history, setHistory] = useState([]);
  const [saved, setSaved] = useState(() => {
    try {
      const raw = localStorage.getItem(SAVED_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [listTab, setListTab] = useState("recent");
  const [stale, setStale] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const didAutoRun = useRef(false);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(SAVED_KEY, JSON.stringify(saved));
    } catch {
      // ignore storage errors
    }
  }, [saved]);

  const validateInputs = useCallback((coreVals, advVals) => {
    const errs = {};
    const area = Number(coreVals["Gr Liv Area"]);
    if (!Number.isFinite(area) || area < 1 || area > 4000) {
      errs["Gr Liv Area"] = "Must be between 1 and 4,000 sq ft (model scope).";
    }
    const qual = Number(coreVals["Overall Qual"]);
    if (!Number.isFinite(qual) || qual < 1 || qual > 10) {
      errs["Overall Qual"] = "Must be between 1 and 10.";
    }
    if (coreVals["Year Built"] !== "" && coreVals["Year Built"] !== undefined) {
      const yr = Number(coreVals["Year Built"]);
      if (!Number.isFinite(yr) || yr < 1800 || yr > 2010) {
        errs["Year Built"] = "Ames dataset spans 1872–2010 (no future years).";
      }
    }
    for (const f of ADVANCED_FIELDS) {
      const raw = advVals[f.name];
      if (raw !== "" && raw !== undefined && raw !== null) {
        const num = Number(raw);
        if (!Number.isFinite(num) || num < f.min || num > f.max) {
          errs[f.name] = `Enter ${f.min}–${f.max}.`;
        }
      }
    }
    return errs;
  }, []);

  const runPrediction = useCallback(
    async (coreVals, advVals, targetNb) => {
      const errs = validateInputs(coreVals, advVals);
      setFieldErrors(errs);
      if (Object.keys(errs).length > 0) {
        setError("Please fix the highlighted input values before predicting.");
        return;
      }

      setError("");
      setLoading(true);

      const house = {};
      for (const [name, value] of Object.entries(coreVals)) {
        if (value !== "" && value !== null && value !== undefined) house[name] = Number(value);
      }
      for (const [name, value] of Object.entries(advVals)) {
        if (value !== "" && value !== null && value !== undefined) house[name] = Number(value);
      }
      if (targetNb) house["Neighborhood"] = targetNb;

      try {
        const response = await fetch("/predict", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(house),
        });
        if (!response.ok) {
          let msg = "Please check your property details and try again.";
          try {
            const detail = await response.json();
            if (typeof detail?.detail === "string") msg = detail.detail;
          } catch {
            // keep default
          }
          throw new Error(msg);
        }
        const data = await response.json();
        setResult(data);
        setStale(false);

        const key = JSON.stringify({ c: coreVals, a: advVals, n: targetNb });
        const snapshot = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          key,
          price: data.predicted_price,
          fieldsDefaulted: data.fields_defaulted,
          values: { ...coreVals },
          advanced: { ...advVals },
          neighborhood: targetNb,
          result: data,
          savedAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        };
        setLastSnapshot(snapshot);
        setHistory((prev) => [snapshot, ...prev.filter((item) => item.key !== key)].slice(0, 6));
      } catch (e) {
        setError(e.message || "Could not reach the prediction API.");
      } finally {
        setLoading(false);
      }
    },
    [validateInputs]
  );

  useEffect(() => {
    fetch("/options")
      .then((r) => {
        if (!r.ok) throw new Error("API unavailable");
        return r.json();
      })
      .then((data) => {
        setNeighborhoods(data.neighborhoods || []);
        setApiDefaults(data.defaults || {});
        setModelInfo(data.model_info || null);
        if (!didAutoRun.current) {
          didAutoRun.current = true;
          runPrediction(CORE_DEFAULTS, {}, defaultPreset.neighborhood);
        }
      })
      .catch(() => setError("Could not reach the API. Please try again in a moment."));
  }, [runPrediction, defaultPreset.neighborhood]);

  function handleCoreChange(name, raw) {
    setValues((prev) => ({ ...prev, [name]: raw }));
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next[name];
      return next;
    });
    setActivePreset("");
    if (result) setStale(true);
  }

  function handleAdvChange(name, raw) {
    setAdvanced((prev) => ({ ...prev, [name]: raw }));
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next[name];
      return next;
    });
    setActivePreset("");
    if (result) setStale(true);
  }

  function handleNbChange(next) {
    setNeighborhood(next);
    setActivePreset("");
    if (result) setStale(true);
  }

  function applyPreset(preset) {
    setValues({ ...preset.values });
    setAdvanced({});
    setNeighborhood(preset.neighborhood);
    setActivePreset(preset.id);
    setFieldErrors({});
    runPrediction(preset.values, {}, preset.neighborhood);
  }

  function handleReset() {
    applyPreset(defaultPreset);
  }

  function handleSave() {
    if (!lastSnapshot) return;
    setSaved((prev) => {
      if (prev.some((s) => s.key === lastSnapshot.key)) return prev;
      return [{ ...lastSnapshot, savedLabel: new Date().toLocaleDateString() }, ...prev].slice(0, 10);
    });
    setListTab("saved");
  }

  function removeSaved(id, e) {
    e.stopPropagation();
    setSaved((prev) => prev.filter((item) => item.id !== id));
  }

  function restoreSnapshot(snap) {
    setValues({ ...snap.values });
    setAdvanced({ ...(snap.advanced || {}) });
    setNeighborhood(snap.neighborhood || "");
    setActivePreset("");
    setFieldErrors({});
    if (snap.result) {
      setResult(snap.result);
      setLastSnapshot(snap);
      setStale(false);
    } else {
      runPrediction(snap.values, snap.advanced || {}, snap.neighborhood || "");
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    runPrediction(values, advanced, neighborhood);
  }

  const quality = Number(values["Overall Qual"]) || 1;
  const sliderPct = ((quality - 1) / 9) * 100;
  const activeAdvancedCount = Object.values(advanced).filter((v) => v !== "" && v !== undefined && v !== null).length;
  const isCurrentSaved = lastSnapshot && saved.some((s) => s.key === lastSnapshot.key);
  const featureCount = modelInfo?.feature_count || 79;
  const activeFeaturesCount = result ? Math.max(0, featureCount - result.fields_defaulted) : 7;

  const neighborhoodOptions = useMemo(() => {
    if (neighborhood && !neighborhoods.includes(neighborhood)) return [neighborhood, ...neighborhoods];
    return neighborhoods;
  }, [neighborhood, neighborhoods]);

  const maxAbsImpact = useMemo(() => {
    const items = result?.contributions || [];
    return Math.max(...items.map((c) => Math.abs(c.impact)), 1);
  }, [result]);

  const marketPosition = useMemo(() => {
    const m = result?.market;
    if (!m || !result) return null;
    const min = Math.min(m.min_price, result.predicted_price) * 0.92;
    const max = Math.max(m.max_price, result.predicted_price) * 1.05;
    const span = Math.max(max - min, 1);
    const pct = (v) => Math.max(0, Math.min(100, ((v - min) / span) * 100));
    return {
      min,
      max,
      p25Left: pct(m.p25_price),
      p75Width: Math.max(4, pct(m.p75_price) - pct(m.p25_price)),
      medianLeft: pct(m.median_price),
      overallLeft: pct(m.overall_median),
      estimateLeft: pct(result.predicted_price),
      vsMedian: result.predicted_price - m.median_price,
    };
  }, [result]);

  const visibleList = listTab === "saved" ? saved : history;

  return (
    <div className="page">
      {/* Top Bar */}
      <header className="topbar">
        <div className="brand">
          <div className="brand-icon">
            <Icon.House />
          </div>
          <div>
            <h1>House Price Predictor</h1>
            <p className="subtitle">
              Ames, Iowa residential analytics &middot; {modelInfo?.year_range || "2006–2010"} sales
            </p>
          </div>
        </div>

        <div className="topbar-actions no-print">
          <span className="pill pill-live" title="Model-level test-set metric; not per-house accuracy">
            <span className="dot" aria-hidden="true" />
            {modelInfo ? `${modelInfo.algorithm} · Test R² 0.958` : "Ridge Model · R² 0.958"}
          </span>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
            title={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
            aria-label={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
          >
            {theme === "light" ? <Icon.Moon /> : <Icon.Sun />}
          </button>
        </div>
      </header>

      {/* Main Two-Column Workspace */}
      <div className="workspace">
        {/* LEFT: Input Workspace */}
        <section className="card input-card no-print" aria-labelledby="input-heading">
          <div className="card-header">
            <div>
              <h2 id="input-heading">Property details</h2>
              <p className="card-desc">Organize specs below or load a sample home to update the valuation.</p>
            </div>
            <button type="button" className="text-btn" onClick={handleReset} title="Reset to default Family Home">
              <Icon.Rotate />
              Reset
            </button>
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

          <form onSubmit={handleSubmit} noValidate>
            {/* Group 1: Property Information */}
            <div className="form-group">
              <div className="group-heading">
                <Icon.House />
                <span>Property information</span>
              </div>

              <div className="quality-box">
                <div className="quality-header">
                  <label htmlFor="overall-qual">Overall quality</label>
                  <span className="quality-badge">
                    <strong>{quality}/10</strong> &middot; {QUALITY_LABELS[quality]}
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
                  onChange={(e) => handleCoreChange("Overall Qual", Number(e.target.value))}
                  className="slider"
                />
                <div className="slider-ticks" aria-hidden="true">
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                    <span key={n} className={n === quality ? "tick-active" : ""}>{n}</span>
                  ))}
                </div>
              </div>

              <div className="fields-2col">
                <label className="field">
                  <span className="field-label">Living area</span>
                  <div className="input-wrap">
                    <input
                      type="number"
                      min="1"
                      max="4000"
                      placeholder={apiDefaults["Gr Liv Area"] ? String(Math.round(apiDefaults["Gr Liv Area"])) : "1710"}
                      value={values["Gr Liv Area"]}
                      onChange={(e) => handleCoreChange("Gr Liv Area", e.target.value)}
                      className={fieldErrors["Gr Liv Area"] ? "invalid" : ""}
                    />
                    <span className="input-unit">sq ft</span>
                  </div>
                  {fieldErrors["Gr Liv Area"] && <span className="field-error">{fieldErrors["Gr Liv Area"]}</span>}
                </label>

                <label className="field">
                  <span className="field-label">Year built</span>
                  <div className="input-wrap">
                    <input
                      type="number"
                      min="1872"
                      max="2010"
                      placeholder={apiDefaults["Year Built"] ? String(Math.round(apiDefaults["Year Built"])) : "1973"}
                      value={values["Year Built"]}
                      onChange={(e) => handleCoreChange("Year Built", e.target.value)}
                      className={fieldErrors["Year Built"] ? "invalid" : ""}
                    />
                    <span className="input-unit">yr</span>
                  </div>
                  {fieldErrors["Year Built"] && <span className="field-error">{fieldErrors["Year Built"]}</span>}
                </label>
              </div>
            </div>

            {/* Group 2: Space & Facilities */}
            <div className="form-group">
              <div className="group-heading">
                <Icon.Layers />
                <span>Space &amp; facilities</span>
              </div>

              <div className="fields-3col">
                <label className="field">
                  <span className="field-label">Basement</span>
                  <div className="input-wrap">
                    <input
                      type="number"
                      min="0"
                      max="4000"
                      placeholder={apiDefaults["Total Bsmt SF"] ? String(Math.round(apiDefaults["Total Bsmt SF"])) : "984"}
                      value={values["Total Bsmt SF"]}
                      onChange={(e) => handleCoreChange("Total Bsmt SF", e.target.value)}
                    />
                    <span className="input-unit">sf</span>
                  </div>
                </label>

                <label className="field">
                  <span className="field-label">Garage</span>
                  <div className="input-wrap">
                    <input
                      type="number"
                      min="0"
                      max="5"
                      placeholder={apiDefaults["Garage Cars"] ? String(Math.round(apiDefaults["Garage Cars"])) : "2"}
                      value={values["Garage Cars"]}
                      onChange={(e) => handleCoreChange("Garage Cars", e.target.value)}
                    />
                    <span className="input-unit">cars</span>
                  </div>
                </label>

                <label className="field">
                  <span className="field-label">Full baths</span>
                  <div className="input-wrap">
                    <input
                      type="number"
                      min="0"
                      max="4"
                      placeholder={apiDefaults["Full Bath"] ? String(Math.round(apiDefaults["Full Bath"])) : "2"}
                      value={values["Full Bath"]}
                      onChange={(e) => handleCoreChange("Full Bath", e.target.value)}
                    />
                    <span className="input-unit">qty</span>
                  </div>
                </label>
              </div>
            </div>

            {/* Group 3: Location */}
            <div className="form-group">
              <div className="group-heading">
                <Icon.MapPin />
                <span>Location</span>
              </div>

              <label className="field">
                <span className="field-label">Neighborhood (Ames, Iowa)</span>
                <select value={neighborhood} onChange={(e) => handleNbChange(e.target.value)}>
                  <option value="">Typical (model default)</option>
                  {neighborhoodOptions.map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </label>
            </div>

            {/* Group 4: Expandable Advanced Features */}
            <div className="advanced-wrap">
              <button
                type="button"
                className="advanced-toggle"
                onClick={() => setShowAdvanced((s) => !s)}
                aria-expanded={showAdvanced}
              >
                <span className="advanced-title">
                  <Icon.Sliders />
                  Advanced property features
                  {activeAdvancedCount > 0 && <span className="count-badge">{activeAdvancedCount} set</span>}
                </span>
                <Icon.Chevron open={showAdvanced} />
              </button>

              {showAdvanced && (
                <div className="advanced-panel">
                  <p className="advanced-note">
                    Optional refinements from the model&rsquo;s {featureCount} features. Leave blank to keep each feature&rsquo;s typical training value.
                  </p>
                  <div className="fields-2col">
                    {ADVANCED_FIELDS.map((f) => (
                      <label key={f.name} className="field">
                        <span className="field-label">{f.label}</span>
                        <div className="input-wrap">
                          <input
                            type="number"
                            min={f.min}
                            max={f.max}
                            step={f.step}
                            placeholder={
                              apiDefaults[f.name] !== undefined
                                ? `Typ. ${Math.round(apiDefaults[f.name])}`
                                : f.hint
                            }
                            value={advanced[f.name] ?? ""}
                            onChange={(e) => handleAdvChange(f.name, e.target.value)}
                            className={fieldErrors[f.name] ? "invalid" : ""}
                          />
                          <span className="input-unit">{f.unit}</span>
                        </div>
                        {fieldErrors[f.name] && <span className="field-error">{fieldErrors[f.name]}</span>}
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {error && <p className="error" role="alert">{error}</p>}

            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? (
                <>
                  <span className="spinner" aria-hidden="true" />
                  Calculating estimate...
                </>
              ) : (
                <>
                  <Icon.Spark />
                  {stale ? "Update valuation" : "Predict price"}
                </>
              )}
            </button>
          </form>
        </section>

        {/* RIGHT: Valuation & Model Insights */}
        <section className="analytics-side">
          {/* Hero Prediction Card */}
          <div className={`hero-card ${stale ? "is-stale" : ""}`} aria-live="polite">
            <div className="hero-header">
              <span className="hero-eyebrow">Estimated property value</span>
              <div className="hero-header-right">
                {stale && <span className="stale-tag">Inputs changed</span>}
                <div className="hero-actions no-print">
                  <button
                    type="button"
                    className={`hero-action-btn ${isCurrentSaved ? "saved" : ""}`}
                    onClick={handleSave}
                    disabled={!lastSnapshot}
                    title={isCurrentSaved ? "Saved to comparisons" : "Save this estimate"}
                  >
                    <Icon.Bookmark filled={isCurrentSaved} />
                    {isCurrentSaved ? "Saved" : "Save"}
                  </button>
                  <button
                    type="button"
                    className="hero-action-btn"
                    onClick={() => window.print()}
                    disabled={!result}
                    title="Download PDF valuation report"
                  >
                    <Icon.Printer />
                    PDF
                  </button>
                </div>
              </div>
            </div>

            {result && lastSnapshot ? (
              <>
                <div className="hero-price">{fmtUsd(result.predicted_price)}</div>
                <p className="hero-meta">
                  Ames, Iowa &middot; <strong>{lastSnapshot.neighborhood || "Typical"}</strong> &middot;{" "}
                  {Number(lastSnapshot.values["Gr Liv Area"]).toLocaleString("en-US")} sq ft &middot;{" "}
                  Quality {lastSnapshot.values["Overall Qual"]}/10
                </p>

                {/* Visual ±MAE Range Bar */}
                <div className="range-box">
                  <div className="range-labels">
                    <span>
                      <small>Lower estimate</small>
                      <strong>{fmtUsd(Math.max(0, result.predicted_price - TEST_MAE))}</strong>
                    </span>
                    <span className="range-center-label">±MAE band</span>
                    <span className="right">
                      <small>Upper estimate</small>
                      <strong>{fmtUsd(result.predicted_price + TEST_MAE)}</strong>
                    </span>
                  </div>
                  <div className="range-track" aria-hidden="true">
                    <div className="range-fill" />
                    <div className="range-pin" />
                  </div>
                  <p className="range-disclaimer">
                    Illustrative ±$11.7k band based on test-set average error (MAE). Not a formal confidence interval or appraisal.
                  </p>
                </div>

                {/* Compact Derived KPIs */}
                <div className="hero-kpis">
                  <div className="hero-kpi">
                    <span className="kpi-label">Price / sq ft</span>
                    <span className="kpi-value">
                      ${Math.round(result.predicted_price / Math.max(Number(lastSnapshot.values["Gr Liv Area"]), 1))}
                    </span>
                  </div>
                  <div className="hero-kpi">
                    <span className="kpi-label">Baseline typical home</span>
                    <span className="kpi-value">
                      {result.baseline_price ? fmtUsd(result.baseline_price) : "—"}
                    </span>
                  </div>
                  <div className="hero-kpi">
                    <span className="kpi-label">Inputs provided</span>
                    <span className="kpi-value">
                      {activeFeaturesCount} / {featureCount}
                    </span>
                  </div>
                </div>
              </>
            ) : (
              <div className="hero-empty">
                <div className="hero-price">&mdash;</div>
                <p className="hero-meta">
                  {loading ? "Loading valuation model..." : "Enter property details to generate a valuation."}
                </p>
              </div>
            )}
          </div>

          {/* Model Performance & Info Card */}
          <div className="card model-card">
            <div className="card-header-tight">
              <h3>Model evaluation</h3>
              <span className="subtle-tag">Held-out 20% test set</span>
            </div>

            <div className="metrics-grid">
              {METRICS_META.map((m) => (
                <div key={m.label} className="metric" tabIndex={0}>
                  <span className="metric-value">{m.value}</span>
                  <span className="metric-label">
                    {m.label} <Icon.Info />
                  </span>
                  <div className="tooltip" role="tooltip">{m.tip}</div>
                </div>
              ))}
            </div>

            <div className="model-meta-row">
              <span><strong>Algorithm:</strong> {modelInfo ? `${modelInfo.algorithm} (α=${modelInfo.alpha})` : "Ridge (α=30)"}</span>
              <span><strong>Training split:</strong> {modelInfo ? `${modelInfo.training_rows.toLocaleString("en-US")} homes` : "2,340 homes"}</span>
              <span><strong>Scope:</strong> &le; {modelInfo?.max_area_sqft?.toLocaleString("en-US") || "4,000"} sq ft</span>
            </div>
            <p className="disclaimer-text">
              Test-set metrics summarize overall past performance and do not guarantee accuracy for any individual property. Remaining {result ? result.fields_defaulted : 72} unedited features use typical training defaults.
            </p>
          </div>

          {/* Neighborhood Market Position */}
          {result?.market && marketPosition && (
            <div className="card market-card">
              <div className="card-header-tight">
                <h3>Market context &middot; {result.market.name}</h3>
                <span className="subtle-tag">{result.market.count} historical sales</span>
              </div>

              <div className="market-summary">
                <div>
                  <span className="m-label">Neighborhood median</span>
                  <strong className="m-val">{fmtUsd(result.market.median_price)}</strong>
                </div>
                <div>
                  <span className="m-label">Median / sq ft</span>
                  <strong className="m-val">
                    {result.market.median_ppsf ? `$${Math.round(result.market.median_ppsf)}` : "—"}
                  </strong>
                </div>
                <div>
                  <span className="m-label">vs. median</span>
                  <strong className={`m-val ${marketPosition.vsMedian >= 0 ? "pos" : "neg"}`}>
                    {fmtSignedUsd(marketPosition.vsMedian)}
                  </strong>
                </div>
              </div>

              <div className="dist-wrap">
                <div className="dist-track">
                  <div
                    className="dist-iqr"
                    style={{ left: `${marketPosition.p25Left}%`, width: `${marketPosition.p75Width}%` }}
                    title="Middle 50% of sales (25th to 75th percentile)"
                  />
                  <div
                    className="dist-median"
                    style={{ left: `${marketPosition.medianLeft}%` }}
                    title={`Neighborhood median: ${fmtUsd(result.market.median_price)}`}
                  />
                  <div
                    className="dist-estimate"
                    style={{ left: `${marketPosition.estimateLeft}%` }}
                    title={`Your estimate: ${fmtUsd(result.predicted_price)}`}
                  />
                </div>
                <div className="dist-legend">
                  <span><i className="sw sw-iqr" /> Typical 25th–75th pct ({fmtCompact(result.market.p25_price)}–{fmtCompact(result.market.p75_price)})</span>
                  <span><i className="sw sw-med" /> Median</span>
                  <span><i className="sw sw-est" /> This estimate</span>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* BOTTOM: Deep Analytics Row */}
      <div className="bottom-grid">
        {/* Feature Contributions (Real Leave-One-Out Impact) */}
        <section className="card panel-card" aria-labelledby="explain-heading">
          <div className="card-header-tight">
            <div>
              <h2 id="explain-heading" className="panel-title">
                <Icon.Chart /> What drove this price
              </h2>
              <p className="card-desc">
                Exact model impact when replacing each input with its typical training value (USD).
              </p>
            </div>
          </div>

          {result?.contributions?.length ? (
            <ul className="contrib-list">
              {result.contributions.map((c) => {
                const widthPct = Math.max(2, (Math.abs(c.impact) / maxAbsImpact) * 100);
                const positive = c.impact >= 0;
                return (
                  <li key={c.feature} className="contrib-row">
                    <div className="contrib-meta">
                      <span className="contrib-name">{FEATURE_LABELS[c.feature] || c.feature}</span>
                      <span className="contrib-vals">
                        {fmtFeatureValue(c.feature, c.value)}
                        <small> (typ. {fmtFeatureValue(c.feature, c.default_value)})</small>
                      </span>
                    </div>
                    <div className="contrib-bar-area">
                      <div className="diverging-track" aria-hidden="true">
                        <div className="diverging-half left">
                          {!positive && (
                            <div className="bar-neg" style={{ width: `${widthPct}%` }} />
                          )}
                        </div>
                        <div className="diverging-zero" />
                        <div className="diverging-half right">
                          {positive && (
                            <div className="bar-pos" style={{ width: `${widthPct}%` }} />
                          )}
                        </div>
                      </div>
                      <span className={`contrib-impact ${positive ? "pos" : "neg"}`}>
                        {fmtSignedUsd(c.impact)}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="empty-state">Run a prediction to view real feature contributions.</p>
          )}
          <p className="panel-footnote">
            Computed directly by the trained pipeline (not arbitrary weights). Because the model predicts log(price), individual impacts may not sum linearly to the total delta from baseline.
          </p>
        </section>

        {/* Comparable Historical Sales */}
        <section className="card panel-card" aria-labelledby="comps-heading">
          <div className="card-header-tight">
            <div>
              <h2 id="comps-heading" className="panel-title">
                <Icon.MapPin /> Comparable historical sales
              </h2>
              <p className="card-desc">
                Closest actual sales from the Ames Housing dataset ({modelInfo?.year_range || "2006–2010"}).
              </p>
            </div>
          </div>

          {result?.comparables?.length ? (
            <div className="comps-list">
              {result.comparables.map((comp, idx) => {
                const diff = comp.sale_price - result.predicted_price;
                return (
                  <article key={`${comp.neighborhood}-${comp.sale_price}-${idx}`} className="comp-card">
                    <div className="comp-top">
                      <div>
                        <strong>{comp.neighborhood}</strong>
                        <span className="comp-sold">Sold {comp.yr_sold}</span>
                      </div>
                      <span className={`match-badge ${comp.same_neighborhood ? "same" : ""}`}>
                        {comp.same_neighborhood ? "Same NB" : `${comp.similarity}% match`}
                      </span>
                    </div>
                    <div className="comp-price-row">
                      <span className="comp-price">{fmtUsd(comp.sale_price)}</span>
                      <span className={`comp-diff ${diff >= 0 ? "pos" : "neg"}`}>
                        {fmtSignedUsd(diff)} vs est.
                      </span>
                    </div>
                    <div className="comp-specs">
                      <span>{comp.gr_liv_area.toLocaleString("en-US")} sf</span>
                      <span>Q{comp.overall_qual}/10</span>
                      <span>Built {comp.year_built}</span>
                      <span>{comp.garage_cars} car</span>
                      <span>{comp.full_bath} ba</span>
                      {comp.price_per_sqft && <span>${Math.round(comp.price_per_sqft)}/sf</span>}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <p className="empty-state">Historical comparable properties appear here after estimating.</p>
          )}
        </section>
      </div>

      {/* Saved & Recent Comparisons */}
      <section className="card history-section no-print" aria-labelledby="compare-heading">
        <div className="history-header">
          <div>
            <h2 id="compare-heading" className="panel-title">Prediction history &amp; comparisons</h2>
            <p className="card-desc">Click any property to reload its inputs and compare against the current estimate.</p>
          </div>
          <div className="tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={listTab === "recent"}
              className={`tab-btn ${listTab === "recent" ? "active" : ""}`}
              onClick={() => setListTab("recent")}
            >
              Recent <span className="tab-count">{history.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={listTab === "saved"}
              className={`tab-btn ${listTab === "saved" ? "active" : ""}`}
              onClick={() => setListTab("saved")}
            >
              Saved <span className="tab-count">{saved.length}</span>
            </button>
          </div>
        </div>

        {visibleList.length ? (
          <div className="history-table-wrap">
            <table className="history-table">
              <thead>
                <tr>
                  <th>Neighborhood</th>
                  <th>Size</th>
                  <th>Quality</th>
                  <th>Built</th>
                  <th>Predicted</th>
                  <th>vs. Current</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {visibleList.map((item) => {
                  const isCurrent = lastSnapshot && item.key === lastSnapshot.key && !stale;
                  const diff = result ? item.price - result.predicted_price : 0;
                  return (
                    <tr
                      key={item.id}
                      className={isCurrent ? "current-row" : ""}
                      onClick={() => restoreSnapshot(item)}
                    >
                      <td>
                        <strong>{item.neighborhood || "Typical"}</strong>
                        {isCurrent && <span className="cur-pill">Current</span>}
                      </td>
                      <td>{Number(item.values["Gr Liv Area"]).toLocaleString("en-US")} sq ft</td>
                      <td>Q{item.values["Overall Qual"]}/10</td>
                      <td>{item.values["Year Built"] || "—"}</td>
                      <td className="num"><strong>{fmtUsd(item.price)}</strong></td>
                      <td className="num">
                        {isCurrent ? (
                          <span className="muted">—</span>
                        ) : (
                          <span className={diff >= 0 ? "pos" : "neg"}>{fmtSignedUsd(diff)}</span>
                        )}
                      </td>
                      <td className="actions-cell">
                        {listTab === "saved" && (
                          <button
                            type="button"
                            className="del-btn"
                            onClick={(e) => removeSaved(item.id, e)}
                            title="Remove saved estimate"
                            aria-label="Remove saved estimate"
                          >
                            <Icon.Trash />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="empty-state">
            {listTab === "saved"
              ? "No saved estimates yet. Click Save on the valuation card to keep properties here across visits."
              : "Your recent valuations will appear here."}
          </p>
        )}
      </section>
    </div>
  );
}
