// Motion primitives (ADR-015, docs/design/ui-craft-guidelines.md): the pure maths and the hold-to-confirm state machine.
import { test } from "node:test";
import assert from "node:assert/strict";
import { atRest, magneticPull, rubberBand, springStep, velocityTilt } from "../components/motion/math.ts";
import { holdAnnouncement, holdReducer } from "../components/motion/hold.ts";

test("rubber-band: resistance grows, never reaches the limit, keeps the sign", () => {
  assert.equal(rubberBand(0, 100), 0);
  assert.equal(rubberBand(50, 0), 0);
  const a = rubberBand(50, 100);
  const b = rubberBand(100, 100);
  const c = rubberBand(10_000, 100);
  assert.ok(a > 0 && a < 50, "moves less than the pointer");
  assert.ok(b > a && b - a < a, "each extra pixel moves it less");
  assert.ok(c < 100 && c > 95, "approaches the limit");
  assert.equal(rubberBand(-50, 100), -a);
});

test("velocity tilt: proportional, clamped, safe on junk", () => {
  assert.equal(velocityTilt(0), 0);
  assert.equal(velocityTilt(400), 4);
  assert.equal(velocityTilt(5000), 8);
  assert.equal(velocityTilt(-5000), -8);
  assert.equal(velocityTilt(5000, 12), 12);
  assert.equal(velocityTilt(Number.NaN), 0);
  assert.equal(velocityTilt(Number.POSITIVE_INFINITY), 0);
});

test("spring: settles on the target within ~400 ms at 60 fps", () => {
  let x = 0;
  let v = 0;
  let frames = 0;
  while (!atRest(x, v, 6) && frames < 200) {
    [x, v] = springStep(x, v, 6, 1 / 60);
    frames++;
  }
  assert.ok(frames <= 30, `settled in ${frames} frames`);
  assert.ok(Math.abs(x - 6) < 0.05);
});

test("magnetic pull is clamped to its maximum", () => {
  assert.equal(magneticPull(10, 6), 3);
  assert.equal(magneticPull(100, 6), 6);
  assert.equal(magneticPull(-100, 6), -6);
});

const run = (events, from = "idle") => events.reduce((p, e) => holdReducer(p, e), from);

test("hold: press, hold to the end, done, reset", () => {
  assert.equal(run([{ type: "press" }]), "holding");
  assert.equal(run([{ type: "press" }, { type: "complete" }]), "done");
  // The release and the click that follow a completed pointer hold change nothing.
  assert.equal(run([{ type: "press" }, { type: "complete" }, { type: "release" }, { type: "click", engaged: true }]), "done");
  assert.equal(run([{ type: "reset" }], "done"), "idle");
});

test("hold: releasing early or cancelling drains, then idles; a new press resumes from draining", () => {
  assert.equal(run([{ type: "press" }, { type: "release" }]), "draining");
  assert.equal(run([{ type: "press" }, { type: "cancel" }]), "draining");
  assert.equal(run([{ type: "press" }, { type: "release" }, { type: "drained" }]), "idle");
  assert.equal(run([{ type: "press" }, { type: "release" }, { type: "press" }]), "holding");
  // The click that ends an early pointer release is engaged: it must not arm or confirm.
  assert.equal(run([{ type: "press" }, { type: "release" }, { type: "click", engaged: true }]), "draining");
});

test("hold: a click with no press (assistive tech) arms, a second confirms; timeout or blur disarms", () => {
  assert.equal(run([{ type: "click", engaged: false }]), "armed");
  assert.equal(run([{ type: "click", engaged: false }, { type: "click", engaged: false }]), "done");
  assert.equal(run([{ type: "click", engaged: false }, { type: "disarm" }]), "idle");
  assert.equal(run([{ type: "click", engaged: false }, { type: "cancel" }]), "idle");
  // Screen readers fake a pointerdown/up before their click (detail 0, so the component sends it unengaged): it still arms.
  assert.equal(run([{ type: "press" }, { type: "release" }, { type: "click", engaged: false }]), "armed");
  // …and its second activation (fake press and release from armed, then the click) confirms.
  const fake = [{ type: "press" }, { type: "release" }];
  assert.equal(run([...fake, { type: "click", engaged: false }, ...fake, { type: "click", engaged: false, armed: true }]), "done");
  assert.equal(run([...fake, { type: "click", engaged: false, armed: true }], "armed"), "done");
  assert.equal(run([{ type: "drained" }, { type: "click", engaged: false, armed: true }], "draining"), "done"); // reduced motion: already idle
  // An engaged click never confirms, armed or not.
  assert.equal(run([{ type: "click", engaged: true, armed: true }], "draining"), "draining");
  // Armed, then a real hold also works.
  assert.equal(run([{ type: "click", engaged: false }, { type: "press" }, { type: "complete" }]), "done");
  // A stray complete or drained never fires from the wrong phase.
  assert.equal(run([{ type: "complete" }]), "idle");
  assert.equal(run([{ type: "complete" }], "armed"), "armed");
  assert.equal(run([{ type: "click", engaged: false }], "done"), "done");
});

test("hold announcements: start, cancel, armed and done only", () => {
  assert.equal(holdAnnouncement("idle", "holding"), "start");
  assert.equal(holdAnnouncement("holding", "draining"), "cancel");
  assert.equal(holdAnnouncement("draining", "idle"), null);
  assert.equal(holdAnnouncement("idle", "armed"), "armed");
  assert.equal(holdAnnouncement("holding", "done"), "done");
  assert.equal(holdAnnouncement("armed", "done"), "done");
  assert.equal(holdAnnouncement("done", "idle"), null);
  assert.equal(holdAnnouncement("holding", "holding"), null);
});
