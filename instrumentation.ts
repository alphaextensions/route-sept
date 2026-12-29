import { checkEnv } from "@/lib/env";

/** Runs once when the server starts, not during a build. When it throws, every request fails and the log says why. */
export function register() {
  checkEnv();
}
