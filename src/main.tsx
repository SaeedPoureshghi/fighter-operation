import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// Page-wide styles, needed by the menu before the game code arrives.
import "./App.css";
import Home from "./Home.tsx";
import { registerServiceWorker } from "./pwa";

registerServiceWorker();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Home />
  </StrictMode>
);
