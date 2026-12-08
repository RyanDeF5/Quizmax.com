import "@fontsource-variable/figtree";
import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import { StudyProvider } from "./store.jsx";
createRoot(document.getElementById("root")).render(
  <StudyProvider>
    <App />
  </StudyProvider>,
);
if (location.protocol !== "file:" && "serviceWorker" in navigator)
  window.addEventListener("load", () =>
    navigator.serviceWorker.register("./sw.js").catch(() => {}),
  );
