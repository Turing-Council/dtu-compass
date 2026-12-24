/**
 * Asks one question at a time. Next sends server functions one after the other, so on a slow connection every question asked
 * while typing would wait behind all the older ones. Here only the newest one waits; those it replaces give `undefined`,
 * and a question that fails gives `null`. Make one per kind of question, outside the component. Pure: tested in
 * tests/one-at-a-time.test.mjs.
 */
export function oneAtATime<Q extends unknown[], A>(ask: (...question: Q) => Promise<A>): (...question: Q) => Promise<A | null | undefined> {
  type Turn = { question: Q; done: (answer: A | null | undefined) => void };
  let out = false;
  let next: Turn | null = null;
  const send = async ({ question, done }: Turn) => {
    out = true;
    done(await ask(...question).catch(() => null));
    out = false;
    const waiting = next;
    next = null;
    if (waiting) void send(waiting);
  };
  return (...question) =>
    new Promise((done) => {
      const turn = { question, done };
      if (!out) return void send(turn);
      next?.done(undefined);
      next = turn;
    });
}
