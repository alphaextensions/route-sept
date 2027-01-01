/**
 * What the addresses of this site begin with, from app/ and public/ (proxy.test.ts compares them): add a new page's here too.
 * proxy.ts sends any other address to one that doesn't exist, as it does with the staff pages for anyone who isn't staff.
 * Next.js marks such an answer with a header, so if only the staff pages were sent there, that header would give them away.
 */
export const KNOWN = new Set([
  "", "_next", "account", "api", "auth", "forgot-password", "learn", "practice", "pricing", "privacy", "progress", "results", "review", "robots", "sign-in", "sign-up", "start", "terms", "today",
]);
export const STAFF = "admin";
