import type { Notice as Reason } from "@/components/test-runner/attempt-session";
import { Notice } from "@/components/test-runner/Notice";

const messages: Record<Reason, (work: string) => string> = {
  unreachable: (work) => `No connection right now. ${work} safe on this device and will be sent when it returns. You can go on.`,
  server: (work) => `Something went wrong on our side. ${work} safe on this device, and we keep trying. You can go on.`,
  rejected: (work) => `We couldn’t save this. ${work} safe on this device. Check that the date on this device is right, then load the page again.`,
  locked: (work) => `This lesson isn’t open to you any more, because it is part of premium. ${work} still on this device.`,
  missing: (work) => `We can’t find this lesson any more, so we can’t save this. ${work} still on this device.`,
  "signed-out": (work) => `You are signed out. ${work} safe on this device.`,
  "other-account": (work) => `Another account is signed in now. ${work} safe on this device: sign in with the account you started with.`,
  "too-many": (work) => `We couldn’t save this. ${work} safe on this device.`,
};

/** Says why the server doesn't have the learner's work yet. `work`: "Your answers are" or "Your text is". */
export function SaveNotice({ notice, work }: { notice: Reason; work: string }) {
  const text = messages[notice](work);
  // The runner's own notice offers a new test when something is missing. There is none here.
  return notice === "missing" || notice === "locked" ? <p className="note">{text}</p> : <Notice notice={notice}>{text}</Notice>;
}
