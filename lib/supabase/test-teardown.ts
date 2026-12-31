import { deleteTestUsers } from "./test-users";

/** For both kinds of tests that make accounts. Playwright calls the default export after the last test, Vitest the named one. */
export default deleteTestUsers;
export const teardown = deleteTestUsers;
