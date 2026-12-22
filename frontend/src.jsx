import React, {useState} from "react";
import {createRoot} from "react-dom/client";

function App() {
  const [result, setResult] = useState("");
  async function check(event) {
    event.preventDefault();
    const year = event.target.elements.year.value;
    setResult("Checking...");
    try {
      const response = await fetch("/api/seasons/" + year);
      if (response.status === 404) return setResult("Run python ingest.py " + year);
      if (!response.ok) throw Error();
      const {rows} = await response.json();
      setResult(Object.entries(rows).map(([label, n]) =>
        <p key={label}>{label} / {n.toLocaleString()} rows</p>));
    } catch {
      setResult("Check that FastAPI is running on port 8000.");
    }
  }
  return <main style={{fontFamily:"system-ui",margin:"10vh auto",maxWidth:560,color:"#143e37"}}>
    <h1>Gridiron Analytics</h1>
    <form onSubmit={check}>
      <label>Season <input name="year" type="number" defaultValue="2024" required /></label>
      <button>Check import</button>
    </form>
    <section aria-live="polite">{result}</section>
  </main>;
}
createRoot(document.getElementById("root")).render(<App />);
