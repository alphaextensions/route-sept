export type KeyValue = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Holds what the device refused to store, for as long as the page is open. */
const memory = new Map<string, string>();

/**
 * Storage on this device for one learner, so that nobody's answers are taken for another's on a
 * shared device. When the browser offers none, or it is full, values last while the page is open.
 */
export function learnerStorage(userId: string, device: () => KeyValue = () => localStorage): KeyValue {
  const full = (key: string) => `route-sept:${userId}:${key}`;
  return {
    getItem(key) {
      const kept = memory.get(full(key));
      if (kept !== undefined) return kept;
      try {
        return device().getItem(full(key));
      } catch {
        return null;
      }
    },
    setItem(key, value) {
      try {
        device().setItem(full(key), value);
        memory.delete(full(key));
      } catch {
        memory.set(full(key), value);
      }
    },
    removeItem(key) {
      memory.delete(full(key));
      try {
        device().removeItem(full(key));
      } catch {
        // Nothing was stored there.
      }
    },
  };
}

/** A stored object, or an empty one when there is none that can be read. */
export function readObject(storage: KeyValue, key: string): object {
  try {
    const value: unknown = JSON.parse(storage.getItem(key) ?? "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}
