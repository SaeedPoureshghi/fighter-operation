import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// Page-wide styles, needed by the menu before the game code arrives.
import "./App.css";
import Home from "./Home.tsx";
import { keepAppFullscreen } from "./appFullscreen";

keepAppFullscreen();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Home />
  </StrictMode>
);
