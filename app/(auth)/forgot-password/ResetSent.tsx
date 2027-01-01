import Link from "next/link";
import { Sent } from "../Sent";

/** After a link to choose a password was asked for. `again`: the page with the empty form. */
export function ResetSent({ next, again }: { next: string; again: string }) {
  return (
    <Sent again={again}>
      <p>If there is an account for that address, a link to choose a new password is on its way. Open it within one hour. Your password stays as it is until then.</p>
      <p>
        No mail after a few minutes? Look in your spam folder. There may also be no account yet:{" "}
        <Link href={`/sign-up?next=${encodeURIComponent(next)}`} className="link">
          create one
        </Link>
      </p>
    </Sent>
  );
}
