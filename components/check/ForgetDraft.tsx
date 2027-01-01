"use client";

import { useEffect } from "react";
import { learnerStorage } from "@/components/test-runner/learner-storage";
import { forgetDraft, forgetOtherDrafts } from "./draft";

/** Removes this device's copies of texts that are done with, perhaps on another device: those of earlier tests, and this one's once submitted. */
export function ForgetDraft({
  userId,
  checkId,
  begunAt,
  submitted,
}: {
  userId: string;
  checkId: string;
  /** When this test began. */
  begunAt: string;
  submitted: boolean;
}) {
  useEffect(() => {
    const storage = learnerStorage(userId);
    if (submitted) forgetDraft(storage, checkId);
    forgetOtherDrafts(storage, checkId, begunAt);
  }, [userId, checkId, begunAt, submitted]);
  return null;
}
