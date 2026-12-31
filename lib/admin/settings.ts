/** How long premium lasts when staff choose no end date. */
export const MONTHS_WITHOUT_DATE = 12;
/** Nobody gives premium for longer, so a later year is a slip of the finger. */
export const YEARS_AHEAD = 5;
/** Holds how the emails begin that staff are looking for, on that page only. */
export const SEARCH_COOKIE = "admin-search";
export const SEARCH_PATH = "/admin/learners";
/** The search is forgotten after this, or when staff sign out. */
export const SEARCH_SECONDS = 15 * 60;
/** What stands in the record for a note that staff took out. The database function writes it. */
export const NOTE_REMOVED = "[removed]";
/** With fewer answers than this, a share says little about a question. */
export const ENOUGH_ANSWERS = 5;
