// Connect your AI (AGT-12): the choice in the address, what to paste and the steps.
import { test } from "node:test";
import assert from "node:assert/strict";
import { choice, CLIENTS, connectPath, setupCode, setupSteps } from "../lib/connect.ts";
import { dictionaries } from "../lib/i18n.ts";
import { currentPart } from "../lib/on-this-page.ts";

test("every choice has its own address, and the address gives the choice back", () => {
  for (const { id } of CLIENTS)
    for (const access of ["public", "account"]) {
      const c = choice(Object.fromEntries(new URL(connectPath(id, access), "http://x").searchParams));
      assert.deepEqual([c.client.id, c.access], [id, access]);
    }
  assert.equal(connectPath("claude", "public"), "/connect");
  assert.equal(choice({ client: "nope", access: ["plans", "x"] }).client.id, "claude");
  assert.equal(choice({ access: ["plans", "x"] }).access, "public");
});

test("the files are valid JSON with the address, the commands end with it", () => {
  const url = "https://example.com/mcp";
  assert.equal(JSON.parse(setupCode("cursor", url)).mcpServers["dtu-compass"].url, url);
  assert.deepEqual(JSON.parse(setupCode("vscode", url)).servers["dtu-compass"], { type: "http", url });
  for (const id of ["claude", "chatgpt", "claudeCode", "codex"]) assert.ok(setupCode(id, url).endsWith(url));
});

test("one step shows the code; only with plans you sign in", () => {
  for (const { steps, askPlan } of [dictionaries.en.connect, dictionaries.da.connect])
    for (const { id } of CLIENTS)
      for (const access of ["public", "account"]) {
        const list = setupSteps(steps[id], askPlan, access);
        assert.equal(list.filter((s) => s.code).length, 1, id);
        assert.equal(list.includes(steps[id].signIn), access === "account", id);
        assert.equal(list.at(-1) === askPlan, access === "account", id);
      }
});

test("the part that is read is the last one above the line; at the end of the page the last", () => {
  assert.equal(currentPart([300, 900], 200), 0);
  assert.equal(currentPart([-500, 100, 900], 200), 1);
  assert.equal(currentPart([-500, 100, 400], 200, true), 2);
});
