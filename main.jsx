import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./styles.css";

const root = createRoot(document.getElementById("app"));
const params = new URLSearchParams(location.search);
if (import.meta.env.DEV && params.has("empresa-ensayo")) {
  Promise.all([import("./CompanyView.jsx"), import("./state/companyDemo.js")]).then(([view, demo]) => {
    const CompanyView = view.default;
    root.render(<main className="workspace"><CompanyView
      client={demo.companyDemo(params.get("role") || "owner", params.get("scenario"))}
      user={{ id: "demo" }} section={params.get("empresa-ensayo") === "finance" ? "finance" : "inventory"}
      form={{}} /></main>);
  });
} else root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
