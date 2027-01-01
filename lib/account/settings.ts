/** The daily minutes a learner can choose. The database takes no others. */
export const DAILY_MINUTES = [15, 30, 45, 60] as const;
/** To type before an account is deleted. */
export const DELETE_WORD = "delete";
/** The page after deleting an account, and the cookie that tells it whose account it was. */
export const DELETED_PATH = "/account/deleted";
export const DELETED_COOKIE = "deleted-account";
/** For a form that was opened while someone else was signed in. */
export const OTHER_ACCOUNT = "Another account is signed in now. Load the page again, then try once more.";
