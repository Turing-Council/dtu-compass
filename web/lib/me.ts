// Who is signed in, asked once per page and shared by the header and the assistant launcher: a signed-out visitor
// costs no extra request (02-architecture §4.6: the CDN-cached pages ask from the browser).

/** `/api/auth/me`: `assistant` is whether the api has the built-in assistant configured. */
export type Me = { user: { display_name: string } | null; account_url?: string; assistant?: boolean };

type Asked = { status: number; me?: Me };
let asked: Promise<Asked> | undefined;

function ask(): Promise<Asked> {
  asked ??= fetch("/api/auth/me", { cache: "no-store", signal: AbortSignal.timeout(10_000) })
    .then(async (r) => {
      const body = (await r.json()) as Me; // read also when it says no: an unread answer keeps the request open
      return { status: r.status, me: r.ok ? body : undefined };
    })
    .catch(() => ({ status: 0 }))
    .then((a: Asked) => {
      if (!a.me) asked = undefined;
      return a;
    });
  return asked;
}

/** The answer, or undefined when the api has no web sign-in (404) or didn't answer; a failure is asked again next time. */
export const getMe = (): Promise<Me | undefined> => ask().then((a) => a.me);

export type SignedIn = Me & { user: { display_name: string } };
/** The same for a page that is only yours: who it is, "out", "none" (this api has no sign-in) or "failed". */
export async function whoIsHere(): Promise<SignedIn | "out" | "none" | "failed"> {
  const { status, me } = await ask();
  if (me) return me.user ? { ...me, user: me.user } : "out";
  return status === 404 ? "none" : "failed";
}

// What the header shows of the student and what a page has just learnt: a new name, or how many requests wait now.
const NEWS = "me-news";
type News = { name?: string; waiting?: number };
/** Tells the header, so that it does not wait for the next page load. A new name is also the answer from now on. */
export function tellHeader(news: News) {
  const { name } = news;
  if (name !== undefined) asked = asked?.then((a) => (a.me?.user ? { ...a, me: { ...a.me, user: { ...a.me.user, display_name: name } } } : a));
  window.dispatchEvent(new CustomEvent(NEWS, { detail: news }));
}
export function onNews(listen: (news: News) => void): () => void {
  const hear = (e: Event) => listen((e as CustomEvent<News>).detail);
  window.addEventListener(NEWS, hear);
  return () => window.removeEventListener(NEWS, hear);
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
