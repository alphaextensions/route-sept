"use client";

import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useState, useSyncExternalStore, type ReactNode } from "react";
import { learnerStorage } from "@/components/test-runner/learner-storage";
import { PlaceContext } from "@/components/test-runner/place";
import { stepOfVersion } from "@/lib/course/versions";
import { createCourseApi } from "./api";
import { isBehind, type Shown } from "./behind";
import { LostWork, WorkRemoved } from "./LostWork";
import { createOutbox, emptyOutbox, isLost, type Outbox, type OutboxItem } from "./outbox";
import { createReviewApi } from "./review-api";
import { SaveNotice } from "./SaveNotice";

export function createCourseOutbox(userId: string, onSent?: () => void) {
  return createOutbox({
    storage: learnerStorage(userId),
    api(lesson) {
      const { session, work } = createCourseApi(userId, lesson);
      return { save: session.save, ...work };
    },
    review: createReviewApi(userId),
    onSent,
  });
}

/**
 * What of earlier lessons isn't saved yet, and what the learner can do about it. `children`: what the page has to say about its
 * own work, before that. `hide`: the page gives the reason already, so only a choice between two texts is left to show.
 */
export function UnsentNotice({ outbox, items: all, hide, children }: { outbox: Outbox; items: OutboxItem[]; hide?: boolean; children?: ReactNode }) {
  const [removed, setRemoved] = useState(false);
  const items = hide ? all.filter(({ conflict }) => conflict) : all;
  const lost = items.some(isLost);
  const failed = items.find((item) => item.notice && !isLost(item));
  return (
    <>
      <div role="status" className="grid gap-3 empty:sr-only">
        {children}
        {lost && (
          <p className="note">
            Some work from an earlier lesson can’t be saved, because that lesson has changed or isn’t open to you any more. It is still
            on this device, and is sent if the lesson opens to you again.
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
              <a href={`/learn/${lesson}#${step && stepOfVersion(step)}`} className="link">
                Choose which text to keep
              </a>
            </div>
          ))}
      </div>
      {lost ? (
        <div>
          <LostWork outbox={outbox} onGone={() => setRemoved(true)} />
        </div>
      ) : (
        removed && <WorkRemoved />
      )}
    </>
  );
}

/**
 * For the course page and the daily page: sends what lessons and the review have left on this device. Nothing shows when all is
 * saved. `shown`: the progress that the page was made from.
 */
export function UnsentWork({ userId, shown }: { userId: string; shown: Shown }) {
  const router = useRouter();
  const [outbox] = useState(() => createCourseOutbox(userId, () => router.refresh()));
  const { items } = useSyncExternalStore(outbox.subscribe, outbox.getState, () => emptyOutbox);
  // Once for each visit, so that a page that stays behind doesn't load again and again.
  const catchUp = useEffectEvent(() => {
    if (isBehind(learnerStorage(userId), shown)) router.refresh();
  });
  useEffect(() => {
    outbox.start();
    catchUp();
    const look = () => outbox.look();
    addEventListener("storage", look);
    return () => {
      removeEventListener("storage", look);
      outbox.stop();
    };
  }, [outbox]);
  return (
    <PlaceContext value={{ home: "/learn", stillRunning: "", lastButton: "", done: "", ready: { text: "", link: "" }, after: () => "/learn" }}>
      <UnsentNotice outbox={outbox} items={items} />
    </PlaceContext>
  );
}
