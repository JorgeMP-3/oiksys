// @oiksys/client · written by the kit (./devkit preparar): do not edit by hand.
export * from "./capabilities";
export { OikSysError, configureTransport, readCapability, proposeAction, capabilityPath } from "./read";
export { useCapability, type ReadState } from "./react";

export { callOwnApi, useOwnApi } from "./own";

export { toolContext, onContextChange, type ToolContext } from "./box";
