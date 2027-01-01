import "server-only";
import { createHash } from "node:crypto";

/** Shuffles a lesson's options differently for each learner, and the same way at every visit. */
export const learnerSeed = (userId: string) => createHash("sha256").update(`shuffle:${userId}`).digest("hex").slice(0, 12);
