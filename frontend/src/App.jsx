import { useEffect, useState } from "react";

// name = the column name the API expects
const FIELDS = [
  { name: "Overall Qual", label: "Overall quality (1 to 10)", min: 1, max: 10, value: 7, required: true },
  { name: "Gr Liv Area", label: "Living area (sq ft)", min: 1, max: 4000, value: 1710, required: true },
  { name: "Year Built", label: "Year built", min: 1870, max: 2010, value: 2003 },
  { name: "Total Bsmt SF", label: "Basement area (sq ft)", min: 0, max: 4000, value: 856 },
  { name: "Garage Cars", label: "Garage (cars)", min: 0, max: 5, value: 2 },
  { name: "Full Bath", label: "Full bathrooms", min: 0, max: 4, value: 2 },
];

export default function App() {
  const [values, setValues] = useState(Object.fromEntries(FIELDS.map((f) => [f.name, f.value])));
  const [neighborhood, setNeighborhood] = useState("");
  const [neighborhoods, setNeighborhoods] = useState([]);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch("/options")
      .then((r) => r.json())
      .then((data) => setNeighborhoods(data.neighborhoods))
      .catch(() => setError("Could not reach the API."));
  }, []);

  function change(setter) {
    setResult(null); // an old price no longer matches the form
    return setter;
  }

  async function submit(event) {
    event.preventDefault();
    setError("");
    setResult(null);
    setLoading(true);

    const house = {};
    for (const [name, value] of Object.entries(values)) {
      if (value !== "") house[name] = Number(value);
    }
    if (neighborhood) house["Neighborhood"] = neighborhood;

    try {
      const response = await fetch("/predict", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(house),
      });
      if (!response.ok) throw new Error("Please check the values and try again.");
      setResult(await response.json());
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main>
      <h1>House Price Predictor</h1>
      <p className="note">Estimates for Ames, Iowa, based on 2006 to 2010 sales.</p>

      <form onSubmit={submit}>
        {FIELDS.map((f) => (
          <label key={f.name}>
            {f.label}
            <input
              type="number"
              min={f.min}
              max={f.max}
              required={f.required}
              value={values[f.name]}
              onChange={(e) => change(setValues)({ ...values, [f.name]: e.target.value })}
            />
          </label>
        ))}
        <label>
          Neighborhood
          <select value={neighborhood} onChange={(e) => change(setNeighborhood)(e.target.value)}>
            <option value="">Not sure</option>
            {neighborhoods.map((n) => <option key={n}>{n}</option>)}
          </select>
        </label>
        <button disabled={loading}>{loading ? "Predicting..." : "Predict price"}</button>
      </form>

      {error && <p className="error" role="alert">{error}</p>}
      {result && (
        <section aria-live="polite">
          <p>Estimated price</p>
          <strong>${Math.round(result.predicted_price).toLocaleString("en-US")}</strong>
          <p className="note">
            Rough estimate: {result.fields_defaulted} other details were filled with typical values.
          </p>
        </section>
      )}
    </main>
  );
}
