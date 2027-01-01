import "server-only";
import { createHash } from "node:crypto";

/**
 * Names a form by what it is about, as it is now, for the database to do it once. The same form in a second tab has the same
 * name, and so does one that is sent again later. Once something was done, or a form was refused, `state` differs and the next form is a new one.
 */
export function formKey(about: string, ...state: (string | number | undefined)[]): string {
  const hash = createHash("sha256").update(JSON.stringify([about, ...state])).digest("hex");
  // The database keeps it as a UUID, of the version that is made from other data.
  return hash.replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*$/, "$1-$2-8$3-8$4-$5");
}
