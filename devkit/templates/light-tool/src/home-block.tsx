// The optional block of the tool (README.md): off until the manifest declares it.
import { createRoot } from "react-dom/client";
import { useCapacidad } from "@oiksys/cliente";
import { View } from "./App";
import "./index.css";

function Block() {
  return <View state={useCapacidad("bff.clientes", {})} />;
}
createRoot(document.getElementById("root")!).render(<Block />);
