"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { learnerStorage } from "@/components/test-runner/learner-storage";
import { PlaceContext } from "@/components/test-runner/place";
import { createRequest } from "@/components/test-runner/api";
import { nearDays } from "@/lib/course/review";
import { createCourseApi, localDay } from "./api";
import { createOutbox, emptyOutbox, type OutboxItem } from "./outbox";
import { SaveNotice } from "./SaveNotice";

export function createCourseOutbox(userId: string, onSent?: () => void) {
  const request = createRequest(userId);
  return createOutbox({
    storage: learnerStorage(userId),
    api(lesson) {
      const { session, work } = createCourseApi(userId, lesson);
      return { save: session.save, ...work };
    },
    // The server takes no day further off than these. An answer that has waited longer counts from the day it is sent.
    review: (card, { remembered, day }) =>
      request("PUT", `/api/review/${card}`, { remembered, today: nearDays().includes(day) ? day : localDay() }),
    onSent,
  });
}

/** What of earlier lessons isn't saved yet, and what the learner can do about it. */
export function UnsentNotice({ items }: { items: OutboxItem[] }) {
  const isGone = ({ notice }: OutboxItem) => notice === "locked" || notice === "missing";
  const failed = items.find((item) => item.notice && !isGone(item));
  return (
    <>
      {items.some(isGone) && (
        <p className="note">
          Some work from an earlier lesson can’t be saved, because that lesson isn’t open to you any more. It is still on this device.
        </p>
      )}
      {failed && (
        <SaveNotice notice={failed.notice!} work={failed.lesson === null ? "Your answers from the review are" : "Work from an earlier lesson is"} />
      )}
      {items
        .filter(({ conflict }) => conflict)
        .map(({ lesson, step }) => (
          <div key={`${lesson} ${step}`} className="note">
            <p>A text of yours was also changed on another device. Both are safe, and this one is not saved until you choose.</p>
            {/* A full load: the lesson asks the server for the other text. */}
            <a href={`/learn/${lesson}#${step}`} className="link">
              Choose which text to keep
            </a>
          </div>
        ))}
    </>
  );
}

/** For the course page and the daily page: sends what lessons and the review have left on this device. Nothing shows when all is saved. */
export function UnsentWork({ userId }: { userId: string }) {
  const router = useRouter();
  const [outbox] = useState(() => createCourseOutbox(userId, () => router.refresh()));
  const { items } = useSyncExternalStore(outbox.subscribe, outbox.getState, () => emptyOutbox);
  useEffect(() => {
    outbox.start();
    const look = () => outbox.look();
    addEventListener("storage", look);
    return () => {
      removeEventListener("storage", look);
      outbox.stop();
    };
  }, [outbox]);
  return (
    <PlaceContext value={{ home: "/learn", stillRunning: "", lastButton: "", done: "", ready: { text: "", link: "" }, after: () => "/learn" }}>
      <div role="status" className="grid gap-3 empty:sr-only">
        <UnsentNotice items={items} />
      </div>
    </PlaceContext>
  );
}
