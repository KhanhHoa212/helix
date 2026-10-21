import { toast as sonner, type ExternalToast } from "sonner";
import type { MouseEvent } from "react";

type Kind = "message" | "success" | "info" | "warning" | "error" | "loading";
type Title = Parameters<typeof sonner>[0];
type Id = string | number;
type Entry = { id: Id; kind: Kind; title: Title; options: ExternalToast };

// Sonner starts timers even for visually hidden toasts. Keep overflow outside
// Sonner until a slot opens, so every notification gets its full reading time.
export function createQueuedToast(
  transport: Pick<typeof sonner, Kind | "dismiss">,
) {
  const entries = new Map<Id, Entry>();
  const active = new Set<Id>();
  const waiting: Id[] = [];
  let sequence = 0;

  function finish(id: Id, expected?: Entry) {
    if (expected && entries.get(id) !== expected) return;
    entries.delete(id);
    active.delete(id);
    const index = waiting.indexOf(id);
    if (index !== -1) waiting.splice(index, 1);
    flush();
  }

  function publish(entry: Entry) {
    const { id, kind, title, options } = entry;
    const wrapAction = (action: ExternalToast["action"]) => {
      if (!action || typeof action !== "object" || !("onClick" in action)) {
        return action;
      }
      return {
        ...action,
        onClick: (event: MouseEvent<HTMLButtonElement>) => {
          action.onClick(event);
          if (!event.defaultPrevented) finish(id, entry);
        },
      };
    };
    transport[kind](title, {
      ...options,
      id,
      action: wrapAction(options.action),
      cancel: wrapAction(options.cancel),
      onDismiss: (value) => {
        try {
          options.onDismiss?.(value);
        } finally {
          finish(id, entry);
        }
      },
      onAutoClose: (value) => {
        try {
          options.onAutoClose?.(value);
        } finally {
          finish(id, entry);
        }
      },
    });
  }

  function flush() {
    while (active.size < 3 && waiting.length) {
      const id = waiting.shift()!;
      const entry = entries.get(id);
      if (!entry || active.has(id)) continue;
      active.add(id);
      publish(entry);
    }
  }

  function enqueue(kind: Kind, title: Title, options: ExternalToast = {}) {
    const id = options.id ?? `helix-toast-${++sequence}`;
    const exists = entries.has(id);
    const entry = { id, kind, title, options };
    entries.set(id, entry);
    if (active.has(id)) publish(entry);
    else if (!exists) waiting.push(id);
    flush();
    return id;
  }

  return Object.assign(
    (title: Title, options?: ExternalToast) =>
      enqueue("message", title, options),
    {
      message: (title: Title, options?: ExternalToast) =>
        enqueue("message", title, options),
      success: (title: Title, options?: ExternalToast) =>
        enqueue("success", title, options),
      info: (title: Title, options?: ExternalToast) =>
        enqueue("info", title, options),
      warning: (title: Title, options?: ExternalToast) =>
        enqueue("warning", title, options),
      error: (title: Title, options?: ExternalToast) =>
        enqueue("error", title, options),
      loading: (title: Title, options?: ExternalToast) =>
        enqueue("loading", title, options),
      dismiss: (id?: Id) => {
        if (id === undefined) {
          entries.clear();
          active.clear();
          waiting.length = 0;
          return transport.dismiss();
        }
        const result = transport.dismiss(id);
        finish(id);
        return result;
      },
    },
  );
}

export const toast = createQueuedToast(sonner);
