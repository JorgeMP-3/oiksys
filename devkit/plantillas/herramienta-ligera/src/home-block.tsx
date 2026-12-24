import { createRoot } from "react-dom/client";
import { useCapacidad } from "@oiksys/cliente";
import { Vista } from "./App";
import "./index.css";

function Block() {
  const estado = useCapacidad("bff.clientes", {});
  return <Vista estado={estado} />;
}
createRoot(document.getElementById("root")!).render(<Block />);
