/** How long Supabase's auth server may take. */
const LONGEST_MS = 5_000;
/** It hands a mail over to the mail server before it answers. */
const MAIL_MS = 10_000;
const isRenewal = (url: URL) => url.searchParams.get("grant_type") === "refresh_token";
/** An answer without a body must be made without one. */
const withoutBody = [204, 205, 304];

/** The whole answer, before the time is up: a server can also hang halfway. */
async function whole(input: RequestInfo | URL, init: RequestInit | undefined, signal: AbortSignal): Promise<Response> {
  const response = await fetch(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, signal]) : signal });
  const body = await response.arrayBuffer();
  return new Response(withoutBody.includes(response.status) ? null : body, { status: response.status, statusText: response.statusText, headers: response.headers });
}

/**
 * What a Supabase client on the server uses to fetch, so that an auth server that hangs can't hold up a page: too late is the same as not
 * reached. What goes to the database passes unchanged. Make one for each client.
 *
 * The renewal of a session is different, because the auth client would go on trying for half a minute. So it is tried here, once more when it
 * fails at once, and no answer is then told to the client as "too many requests", which it doesn't repeat. But it takes that for the
 * end of the session and empties the cookies. `keep` takes those out of what it writes: nobody has said that the session is bad.
 */
export function authFetch(longest = LONGEST_MS) {
  let noAnswer = false;
  async function renew(input: RequestInfo | URL, init: RequestInit | undefined): Promise<Response> {
    const signal = AbortSignal.timeout(longest);
    const ask = () => whole(input, init, signal).catch(() => null);
    let response = await ask();
    if ((!response || response.status >= 500) && !signal.aborted) response = await ask();
    noAnswer = !response || response.status >= 500 || response.status === 429;
    return response && !noAnswer ? response : Response.json({ error_code: "no_answer", msg: "The session could not be renewed" }, { status: 429 });
  }
  return {
    fetch: async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (!url.pathname.startsWith("/auth/v1/")) return fetch(input, init);
      if (isRenewal(url)) return renew(input, init);
      const response = await whole(input, init, AbortSignal.timeout(/\/(otp|recover)$/.test(url.pathname) ? Math.max(longest, MAIL_MS) : longest));
      // A new session, or the end of this one: now what the client writes counts again.
      if (response.ok && /\/(token|verify|logout)$/.test(url.pathname)) noAnswer = false;
      return response;
    },
    keep: <Cookie extends { value: string }>(list: Cookie[]) => (noAnswer ? list.filter(({ value }) => value !== "") : list),
  };
}
