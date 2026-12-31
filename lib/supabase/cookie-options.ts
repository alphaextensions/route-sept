// Cookies travel over HTTPS only in production. Browsers make an exception for http://localhost, so a production build
// still signs in there.
export const cookieOptions = { secure: process.env.NODE_ENV === "production" };
/** Of the session: no script on a page can read it. */
export const sessionCookieOptions = { ...cookieOptions, httpOnly: true };
