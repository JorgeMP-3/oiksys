import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ToolBoundary } from "@oiksys/ui";
import { App } from "./App";
import "./index.css";
import "./print.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ToolBoundary>
      <App />
    </ToolBoundary>
  </StrictMode>,
);
