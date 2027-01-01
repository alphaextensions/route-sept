/**
 * NOT_FOUND also covers another user's attempt. INVALID is a question or place outside the attempt. LOCKED is a lesson
 * that needs premium.
 */
export type AttemptErrorCode = "NOT_FOUND" | "LOCKED" | "ALREADY_FINISHED" | "INVALID" | "TOO_MANY_TESTS" | "TOO_MANY_REPORTS";

export class AttemptError extends Error {
  constructor(readonly code: AttemptErrorCode) {
    super(code);
  }
}

/** A failure on our side. It holds only a fixed or database code, which is safe to log. */
export class ServerFault extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}
