/** Limits that the browser keeps to and the server checks. */
export const MAX_TRIES = 50;
/** As in the database. */
export const NOTE_MAX_LENGTH = 500;
/** The most phrases in one review. The others wait for the next one. */
export const REVIEW_SESSION = 15;
/** The most phrases to ask for in a day, in several goes. With few minutes a day it is one phrase a minute, so that half the time is left for lessons. */
export const REVIEW_DAY = 40;
/** Days between the answer to a request for access and the next request. */
export const REQUEST_WAIT_DAYS = 7;
