import * as React from "react";
import { Toast as ToastPrimitive } from "radix-ui";
import { X } from "lucide-react";
import { cn, focusRing } from "../cn";
import es from "../es";

/* Notices: <Toaster /> once at the top of the module and toast({ title, description, tone }) from anywhere. An error
   notice stays until it is closed. */
export type ToastTone = "neutral" | "good" | "warn" | "bad";
export type ToastInput = { title: string; description?: string; tone?: ToastTone; duration?: number };
type Item = ToastInput & { id: number };

let items: Item[] = [];
let next = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function toast(input: ToastInput): number {
  const id = next++;
  items = [...items, { ...input, id }];
  emit();
  return id;
}

export function dismissToast(id: number) {
  items = items.filter((t) => t.id !== id);
  emit();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

const tones: Record<ToastTone, string> = {
  neutral: "border-line",
  good: "border-good",
  warn: "border-warn",
  bad: "border-bad",
};

export function Toaster({ label = es.notices, closeLabel = es.closeNotice }: { label?: string; closeLabel?: string }) {
  const list = React.useSyncExternalStore(subscribe, () => items, () => items);
  return (
    <ToastPrimitive.Provider swipeDirection="right" label={label}>
      {list.map((t) => {
        const tone = t.tone ?? "neutral";
        return (
          <ToastPrimitive.Root
            key={t.id}
            data-slot="toast"
            type={tone === "bad" ? "foreground" : "background"}
            duration={t.duration ?? (tone === "bad" ? Infinity : 5000)}
            onOpenChange={(open) => !open && dismissToast(t.id)}
            className={cn("relative grid gap-1 rounded-lg border border-l-4 bg-raised py-3 pr-10 pl-4 text-fg shadow-pop", tones[tone])}
          >
            <ToastPrimitive.Title className="text-b font-medium">{t.title}</ToastPrimitive.Title>
            {t.description && <ToastPrimitive.Description className="text-m text-fg-2">{t.description}</ToastPrimitive.Description>}
            <ToastPrimitive.Close
              aria-label={closeLabel}
              className={cn("absolute top-2 right-2 inline-flex size-control-sm cursor-pointer items-center justify-center rounded-sm text-fg-3 hover:bg-surface-2 hover:text-fg", focusRing)}
            >
              <X aria-hidden className="size-4" />
            </ToastPrimitive.Close>
          </ToastPrimitive.Root>
        );
      })}
      <ToastPrimitive.Viewport className="fixed right-0 bottom-0 z-[60] m-0 flex w-full max-w-sm list-none flex-col gap-2 p-4 outline-none" />
    </ToastPrimitive.Provider>
  );
}
