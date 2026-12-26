// @oiksys/client · a React hook to read a capability. Written by the kit: do not edit by hand.
import { useEffect, useState } from "react";
import type { CapabilityId, CapabilityParams, CapabilityAnswers } from "./capabilities";
import { OikSysError, readCapability } from "./read";

export type ReadState<T> =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; data: T }
  | { status: "error"; error: OikSysError };

/**
 * Read a capability, and again when its parameters change. With `params` at `null` it does not read (`idle`):
 * useful to wait until the person chooses a client.
 */
export function useCapability<I extends CapabilityId>(id: I, params: CapabilityParams[I] | null): ReadState<CapabilityAnswers[I]> {
  const key = params === null ? null : JSON.stringify(params);
  const [state, setState] = useState<ReadState<CapabilityAnswers[I]>>(params === null ? { status: "idle" } : { status: "loading" });
  useEffect(() => {
    if (key === null) {
      setState({ status: "idle" });
      return;
    }
    const controller = new AbortController();
    setState({ status: "loading" });
    readCapability(id, JSON.parse(key) as CapabilityParams[I], { signal: controller.signal })
      .then((data) => setState({ status: "ready", data }))
      .catch((e: unknown) => {
        if ((e as Error).name === "AbortError") return;
        setState({ status: "error", error: e instanceof OikSysError ? e : new OikSysError(0, "network", id) });
      });
    return () => controller.abort();
  }, [id, key]);
  return state;
}
