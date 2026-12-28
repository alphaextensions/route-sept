/** Request header in which the proxy tells the server which page was asked for. */
export const PATH_HEADER = "x-pathname";

const DEFAULT_PATH = "/progress";
const BASE = "http://internal.invalid";

/**
 * The page to go to after signing in. Only a path on this site is accepted, so a crafted
 * link can't send a learner elsewhere; anything else becomes /progress.
 */
export function safeNext(value: string | null | undefined): string {
  // Control characters, spaces and backslashes: browsers drop or rewrite these.
  if (!value?.startsWith("/") || /[\u0000-\u0020\u007f\\]/.test(value)) return DEFAULT_PATH;
  // The same, or a slash, percent-encoded in the path (%25 would hide a second layer).
  const path = value.split(/[?#]/, 1)[0];
  if (/%([01][0-9a-f]|2[05f]|5c|7f)/i.test(path)) return DEFAULT_PATH;
  // Resolve dot segments first: "/.//host" becomes "//host", which names another site.
  const { origin, pathname, search, hash } = new URL(value, BASE);
  if (origin !== BASE || pathname.startsWith("//")) return DEFAULT_PATH;
  return pathname + search + hash;
}
