import { LocalDate } from "@/components/LocalDate";
import type { Access } from "@/lib/course/requests";
import { formatDay } from "@/lib/format-date";
import { SITE_TIME_ZONE } from "@/lib/site-time";

/** Signing in comes back to the form. */
export const SIGN_IN_TO_ASK = `/sign-in?next=${encodeURIComponent("/pricing#access")}`;

/** A moment that matters to the learner, on their own calendar. */
export const Day = ({ iso }: { iso: string }) => <LocalDate day iso={iso} utc={`${formatDay(iso, "UTC")} (UTC)`} />;

/** The last day of premium. Staff choose that day on the site's calendar, so it is the same wherever the learner is. */
export const PremiumDay = ({ iso }: { iso: string }) => <time dateTime={iso}>{formatDay(iso, SITE_TIME_ZONE)}</time>;

/** Where the learner's access or their request for it stands, in a sentence or two. Nothing when they have had neither. */
export function RequestStatus({ access }: { access: Access }) {
  switch (access.state) {
    case "premium":
      return access.asked ? <p>We said yes to your request.</p> : null;
    case "waiting":
      return (
        <p>
          You asked for premium on <Day iso={access.since} />. Your request is waiting for a person to answer it, and the answer will show here.
        </p>
      );
    case "declined":
    case "ended":
      return (
        <p>
          {access.state === "declined" ? (
            "We couldn’t give you premium this time. Everything that is free stays open to you, and your progress is kept."
          ) : (
            <>
              Your premium access ended on <PremiumDay iso={access.on} />. Your progress is kept, and everything that is free stays open to you.
            </>
          )}{" "}
          {access.askFrom ? (
            <>
              You can ask again from <Day iso={access.askFrom} />.
            </>
          ) : (
            "You can ask again."
          )}
        </p>
      );
    case "none":
      // A request that was closed without an answer on record.
      return access.askFrom ? (
        <p>
          Your last request is closed. You can ask again from <Day iso={access.askFrom} />.
        </p>
      ) : null;
  }
}
