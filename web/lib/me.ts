// Who is signed in, asked once per page and shared by the header and the assistant launcher: a signed-out visitor
// costs no extra request (02-architecture §4.6: the CDN-cached pages ask from the browser).

/** `/api/auth/me`: `assistant` is whether the api has the built-in assistant configured. */
export type Me = { user: { display_name: string } | null; account_url?: string; assistant?: boolean };

let mine: Promise<Me | undefined> | undefined;

/** The answer, or undefined when the api has no web sign-in (404) or didn't answer; a failure is asked again next time. */
export function getMe(): Promise<Me | undefined> {
  mine ??= fetch("/api/auth/me", { cache: "no-store" })
    .then(async (r) => {
      const body = (await r.json()) as Me; // read also when it says no: an unread answer keeps the request open
      return r.ok ? body : undefined;
    })
    .catch(() => undefined)
    .then((me) => {
      if (!me) mine = undefined;
      return me;
    });
  return mine;
}

/** How many requests wait for the signed-in student's yes or no (list_approvals); 0 when it can't be read. */
export async function getWaiting(): Promise<number> {
  try {
    const r = await fetch("/api/v1/list_approvals", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    const body = (await r.json()) as { approvals: unknown[] };
    return r.ok ? body.approvals.length : 0;
  } catch {
    return 0;
  }
}
