// A filtered list is only as complete as the list it came from.
export function countItems<T>(read: {
  status: "loading" | "ready" | "error"; message: string; items: readonly T[]; unavailable?: readonly string[];
}, where?: (item: T) => boolean): number | null {
  if (read.status !== "ready" || read.message || read.unavailable?.length) return null;
  return where ? read.items.filter(where).length : read.items.length;
}
