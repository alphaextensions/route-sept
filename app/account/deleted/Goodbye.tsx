"use client";

import { useEffect, useRef } from "react";
import { learnerStorage } from "@/components/test-runner/learner-storage";
import { DELETED_COOKIE, DELETED_PATH } from "@/lib/account/settings";

/** Takes the answers and texts of the deleted account off this device too. */
export function Goodbye({ learner }: { learner: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const storage = learnerStorage(learner);
    storage.keys().forEach(storage.removeItem);
    document.cookie = `${DELETED_COOKIE}=; path=${DELETED_PATH}; max-age=0`;
    heading.current!.focus();
  }, [learner]);
  return (
    <h1 ref={heading} tabIndex={-1}>
      Your account is deleted
    </h1>
  );
}
