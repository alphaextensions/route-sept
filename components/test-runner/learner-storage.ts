export type KeyValue = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type Device = KeyValue & Pick<Storage, "length" | "key">;

/** Holds what the device refused to store, for as long as the page is open. */
const memory = new Map<string, string>();

/**
 * Storage on this device for one learner, so that nobody's answers are taken for another's on a
 * shared device. When the browser offers none, or it is full, values last while the page is open.
 */
export function learnerStorage(userId: string, device: () => Device = () => localStorage) {
  const full = (key: string) => `route-sept:${userId}:${key}`;
  return {
    getItem(key: string): string | null {
      const kept = memory.get(full(key));
      if (kept !== undefined) return kept;
      try {
        return device().getItem(full(key));
      } catch {
        return null;
      }
    },
    setItem(key: string, value: string): void {
      try {
        device().setItem(full(key), value);
        memory.delete(full(key));
      } catch {
        memory.set(full(key), value);
      }
    },
    removeItem(key: string): void {
      memory.delete(full(key));
      try {
        device().removeItem(full(key));
      } catch {
        // Nothing was stored there.
      }
    },
    /** The names of all that is stored for this learner. */
    keys(): string[] {
      const names = [...memory.keys()];
      try {
        const stored = device();
        for (let i = 0; i < stored.length; i++) names.push(stored.key(i)!);
      } catch {
        // Nothing is stored there.
      }
      const prefix = full("");
      return [...new Set(names)].filter((name) => name.startsWith(prefix)).map((name) => name.slice(prefix.length));
    },
  };
}

export type LearnerStorage = ReturnType<typeof learnerStorage>;

/** Whether any learner has used this browser: what they did stays on it after the session has ended. */
export function usedByLearner(device: () => Device = () => localStorage): boolean {
  try {
    const stored = device();
    return Array.from({ length: stored.length }, (_, i) => stored.key(i)!).some((name) => name.startsWith("route-sept:"));
  } catch {
    return false;
  }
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
