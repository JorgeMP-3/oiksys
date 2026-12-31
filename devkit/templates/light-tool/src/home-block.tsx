// The optional block of the tool (README.md): off until the manifest declares it.
import { createRoot } from "react-dom/client";
import { useCapability } from "@oiksys/client";
import { ToolBoundary } from "@oiksys/ui";
import { View } from "./App";
import "./index.css";

function Block() {
  return <View state={useCapability("bff.my-clients", {})} />;
}
createRoot(document.getElementById("root")!).render(<ToolBoundary><Block /></ToolBoundary>);
