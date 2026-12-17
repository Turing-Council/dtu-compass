// The home page's grade terrain (ADR-012, CAT-11; lib/terrain.ts): which terms it shows, and that it stays in its box.
import { test } from "node:test";
import assert from "node:assert/strict";
import { band, coast, LIMITS, OVERSHOOT, scene, terrainRows, VIEW, WIDTH } from "../lib/terrain.ts";

const counts = (n) => ({ 12: n, 10: n, 7: 2 * n, 4: n, "02": n, "00": n, "-3": 0, passed: 0, failed: 0, absent: 3 });
const term = (t, extra = {}) => ({ term: t, grade_state: "ok", reexam_only: false, grade_counts: counts(10), ...extra });

test("only published 7-step terms from enough students, oldest first, at most `max`", () => {
  const history = [
    term("2021-spring"),
    term("2022-spring"),
    term("2022-aug", { reexam_only: true }),
    term("2023-spring", { grade_state: "hidden", grade_counts: null }),
    term("2024-spring", { grade_counts: { ...counts(0), passed: 50, failed: 5 } }), // pass/fail: no 7-step counts
    term("2025-spring", { grade_counts: counts(1) }), // 7 students
    term("2026-spring"),
  ];
  const rows = terrainRows(history, 10, 2);
  assert.deepEqual(rows.map((r) => r.term), ["2022-spring", "2026-spring"]);
  assert.equal(rows[0].n, 70);
  assert.equal(rows[0].shares.length, 7);
  assert.ok(Math.abs(rows[0].shares.reduce((s, x) => s + x, 0) - 1) < 1e-9);
  assert.equal(rows[0].shares[6], 0); // -3: nobody, so no bar
  assert.deepEqual(terrainRows(history, 5).map((r) => r.term), ["2021-spring", "2022-spring", "2025-spring", "2026-spring"]);
});

test("the scene stays inside its viewBox at every allowed angle, rubber-band overshoot included, with one label per grade and per term", () => {
  const rows = terrainRows(["2023-spring", "2024-spring", "2025-spring", "2026-spring"].map((t) => term(t)), 5);
  const labels = rows.map((r) => r.term);
  // band() never reaches OVERSHOOT, so these are past anything a drag can show.
  for (const yaw of [LIMITS.yaw[0] - OVERSHOOT.yaw, LIMITS.yaw[0], VIEW.yaw, LIMITS.yaw[1], LIMITS.yaw[1] + OVERSHOOT.yaw]) {
    for (const pitch of [LIMITS.pitch[0] - OVERSHOOT.pitch, LIMITS.pitch[0], VIEW.pitch, LIMITS.pitch[1], LIMITS.pitch[1] + OVERSHOOT.pitch]) {
      const s = scene(rows, { yaw, pitch }, labels);
      assert.equal(s.labels.length, 7 + rows.length);
      for (const p of s.polys) {
        for (const xy of p.points.split(" ")) {
          const [x, y] = xy.split(",").map(Number);
          assert.ok(x >= 0 && x <= WIDTH && y >= 0 && y <= s.h, `${p.key} at yaw ${yaw}, pitch ${pitch}: ${xy}`);
        }
      }
    }
  }
  // The still and the first live frame are the same picture.
  assert.deepEqual(scene(rows, VIEW, labels), scene(rows, { ...VIEW }, labels));
});

test("band: free inside LIMITS, past them it gives way less and less and never reaches OVERSHOOT", () => {
  assert.equal(band(VIEW.yaw, "yaw"), VIEW.yaw);
  assert.equal(band(LIMITS.yaw[1], "yaw"), LIMITS.yaw[1]);
  const past = [1, 5, 20, 100, 1e6].map((d) => band(LIMITS.yaw[1] + d, "yaw") - LIMITS.yaw[1]);
  for (let i = 1; i < past.length; i++) assert.ok(past[i] > past[i - 1], "monotonic");
  assert.ok(past[0] < 1 && past.at(-1) < OVERSHOOT.yaw);
  assert.ok(band(LIMITS.pitch[0] - 50, "pitch") > LIMITS.pitch[0] - OVERSHOOT.pitch);
  assert.ok(band(LIMITS.pitch[0] - 50, "pitch") < LIMITS.pitch[0]);
});

test("coast: a flick carries on and stops; past a limit it springs back inside", () => {
  const run = (x, v, axis) => {
    let frames = 0;
    let max = x;
    while ((v !== 0 || x < LIMITS[axis][0] || x > LIMITS[axis][1]) && frames < 600) {
      [x, v] = coast(x, v, 1000 / 60, axis);
      max = Math.max(max, x);
      frames++;
    }
    return { x, v, frames, max };
  };
  const soft = run(VIEW.yaw, 0.02, "yaw"); // a gentle flick to the right: coasts a few degrees, stays inside
  assert.equal(soft.v, 0);
  assert.ok(soft.x > VIEW.yaw + 2 && soft.x <= LIMITS.yaw[1], `${soft.x}`);
  assert.ok(soft.frames < 120, "settles within 2 s");
  const hard = run(LIMITS.yaw[1] - 1, 0.12, "yaw"); // into the limit: overshoots, then lands exactly on it
  assert.ok(hard.max > LIMITS.yaw[1]);
  assert.equal(hard.x, LIMITS.yaw[1]);
  assert.ok(hard.frames < 120);
  const pulled = run(LIMITS.pitch[0] - 30, 0, "pitch"); // let go while stretched past the limit
  assert.equal(pulled.x, LIMITS.pitch[0]);
  assert.deepEqual(coast(VIEW.yaw, 0, 16, "yaw"), [VIEW.yaw, 0]); // at rest stays at rest
});
