import "server-only";

/** Long enough for Supabase to check a password, which takes it a tenth of a second. */
export const STEP = 500;

/**
 * Does this work and answers at the next half second. Supabase answers at once about an address without an account, but for one
 * that has an account it checks the password first, and for a new one it makes the account. Without this, the wait would tell which.
 */
export async function evenly<T>(work: () => Promise<T>, step = STEP): Promise<T> {
  const start = performance.now();
  try {
    return await work();
  } finally {
    const taken = performance.now() - start;
    await new Promise((done) => setTimeout(done, Math.ceil(taken / step) * step - taken));
  }
}
