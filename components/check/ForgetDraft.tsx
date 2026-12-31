"use client";

import { useEffect } from "react";
import { learnerStorage } from "@/components/test-runner/learner-storage";
import { forgetDraft } from "./draft";

/** Removes this device's copy of a text that has been submitted, perhaps on another device. */
export function ForgetDraft({ userId, checkId }: { userId: string; checkId: string }) {
  useEffect(() => forgetDraft(learnerStorage(userId), checkId), [userId, checkId]);
  return null;
}
