import { useEffect, useState, useSyncExternalStore } from "react";
import type { createDraft, DraftState } from "./draft";

/** Keeps a text saved for as long as its page is open. The state is null until the page has read this device: what is typed earlier would be lost. */
export function useDraft(create: () => ReturnType<typeof createDraft>) {
  const [draft] = useState(create);
  const state: DraftState | null = useSyncExternalStore(draft.subscribe, draft.getState, () => null);
  useEffect(() => {
    draft.start();
    // Another tab may change the text, and a page that is put away may never come back.
    const onVisibility = () => {
      if (document.visibilityState === "hidden") draft.leave();
      else draft.look();
    };
    // One that the browser kept may be days old.
    const onPageShow = ({ persisted }: PageTransitionEvent) => {
      if (persisted) draft.look();
    };
    addEventListener("storage", draft.refresh);
    addEventListener("pagehide", draft.leave);
    addEventListener("pageshow", onPageShow);
    addEventListener("online", draft.look);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      removeEventListener("storage", draft.refresh);
      removeEventListener("pagehide", draft.leave);
      removeEventListener("pageshow", onPageShow);
      removeEventListener("online", draft.look);
      document.removeEventListener("visibilitychange", onVisibility);
      draft.stop();
    };
  }, [draft]);
  return [draft, state] as const;
}
