import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Once a part is done, lets the server put the feedback in the place of this page. */
export function useFeedbackOnce(done: boolean) {
  const router = useRouter();
  useEffect(() => {
    if (!done) return;
    router.refresh();
    // Runs once the feedback has taken the place of this page: a screen reader starts at its top.
    return () => {
      scrollTo(0, 0);
      document.querySelector<HTMLElement>("h1[tabindex]")?.focus({ preventScroll: true });
    };
  }, [done, router]);
}
