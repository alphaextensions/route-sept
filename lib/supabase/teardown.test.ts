import { expect, test } from "vitest";
import { deleteTestUsers } from "./test-users";
import * as forPlaywright from "./playwright-teardown";
import * as forVitest from "./vitest-teardown";

// Vitest takes a default export for the setup, and then never calls `teardown`: the accounts would stay.
test("each kind of test run deletes its accounts at its end, in the way it is really called", () => {
  expect({ ...forVitest }).toEqual({ teardown: deleteTestUsers });
  expect({ ...forPlaywright }).toEqual({ default: deleteTestUsers });
});
