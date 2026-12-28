/** NOT_FOUND also covers another user's attempt. INVALID is a question or place outside the attempt. */
export type AttemptErrorCode = "NOT_FOUND" | "ALREADY_FINISHED" | "INVALID";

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
