import { learnerStorage } from "@/components/test-runner/learner-storage";

/** Tells the next page in this tab whose account was deleted. */
const LEAVING = "route-sept:leaving";

/** Before the account is deleted. Nothing is removed yet, as deleting can still fail. */
export function markLeaving(learner: string): void {
  try {
    sessionStorage.setItem(LEAVING, learner);
  } catch {
    // Without storage there is nothing on this device to remove either.
  }
}

/** Once it is deleted: takes the learner's answers and texts off this device too. */
export function forgetLearner(): void {
  try {
    const learner = sessionStorage.getItem(LEAVING);
    if (!learner) return;
    sessionStorage.removeItem(LEAVING);
    for (const device of [() => localStorage, () => sessionStorage]) {
      const storage = learnerStorage(learner, device);
      storage.keys().forEach(storage.removeItem);
    }
  } catch {
    // As above.
  }
}
