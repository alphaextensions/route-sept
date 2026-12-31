import { deleteTestUsers } from "./test-users";

/** Vitest calls this after the last test. Only without a default export: it would call that before the first test, and not this. */
export const teardown = deleteTestUsers;
