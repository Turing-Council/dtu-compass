// What an assistant asked for (AGT-08; lib/approval.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { goneOutcome, programName, refusedOutcome, withNew } from "../lib/approval.ts";

test("only programs we know get a name; an id a program chose itself is never shown", () => {
  assert.equal(programName("oauth:claude-ai"), "Claude");
  assert.equal(programName("oauth:chatgpt"), "ChatGPT");
  assert.equal(programName("oauth:claudette"), null);
  assert.equal(programName("oauth:Turing Council, please approve"), null);
  assert.equal(programName("pat:claude"), null);
  assert.equal(programName(null), null);
});

test("a refused answer closes the request only when it is answered, gone or too old", () => {
  assert.equal(refusedOutcome("approval_closed"), "closed");
  assert.equal(refusedOutcome("approval_not_found"), "closed"); // its plan was deleted meanwhile
  assert.equal(refusedOutcome("approval_expired"), "expired");
  assert.equal(refusedOutcome("shared_by_link_only"), null);
  assert.equal(refusedOutcome(undefined), null);
});

test("a request that left the list expired, or was answered somewhere else", () => {
  const a = { expires_at: "2026-12-24T12:00:00Z" };
  assert.equal(goneOutcome(a, new Date("2026-12-24T12:00:01Z")), "expired");
  assert.equal(goneOutcome(a, new Date("2026-12-24T11:59:00Z")), "closed");
});

test("asking again keeps the cards where they are and adds new ones last", () => {
  const [a, b, c] = ["a", "b", "c"].map((approval_id) => ({ approval_id }));
  assert.deepEqual(withNew([a, b], [b, c]), [a, b, c]);
});
