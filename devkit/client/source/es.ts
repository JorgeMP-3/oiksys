// @oiksys/cliente · what the person reads when an action is tried outside OikSys, and what a wrong call says. Written by
// the kit: do not edit by hand.
export default {
  confirm: "Confirmar",
  cancel: "Cancelar",
  unknownCapability: (id: string) => `capacidad desconocida: ${id}`,
  missingParameter: (id: string, name: string) => `${id}: falta ${name}`,
  unknownParameter: (id: string, name: string) => `${id}: parámetro desconocido ${name}`,
};
