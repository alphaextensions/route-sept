// Session cookies travel over HTTPS only in production. Browsers make an exception for
// http://localhost, so a production build still signs in there.
export const cookieOptions = { secure: process.env.NODE_ENV === "production" };
