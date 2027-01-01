import { useContext } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { PlaceContext } from "./place";

export function LeaveDialog({ recording, onStay, onLeave }: { recording: boolean; onStay: () => void; onLeave: () => void }) {
  const { visitor } = useContext(PlaceContext);
  return (
    <ConfirmDialog title="Leave the test?" stay="Stay" goOn="Leave the test" onStay={onStay} onGoOn={onLeave}>
      <p className="mt-3">
        The clock keeps running while you are away.{" "}
        {visitor
          ? "You can come back until the time is up, but only while this page stays open: without an account nothing is saved."
          : "Your answers are kept, and you can come back until the time is up."}
      </p>
      {recording && <p className="mt-3 font-bold">Leaving ends the recording, and it can’t be played again.</p>}
    </ConfirmDialog>
  );
}
