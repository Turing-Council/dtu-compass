// The home page's big compass (ADR-012, CRS-02; lib/compass.ts): where courses stand, their colour, and how the dial moves.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  blendView, calm, cardPoint, compassLayout, compassScene, FRAMES, lean, loadOf, nearestCourse, needleTo, packCourses, pathData, phoneTurn, pinPoint, reach, restTilt,
  ringNames, sameView, scatter, scrollShare, scrollTilt, shortest, stillView, unpackCourses,
} from "../lib/compass.ts";

const limits = { low_max: 3.1, high_min: 3.7, decimals: 1, min_sample: 30 };
const courses = Array.from({ length: 300 }, (_, i) => ({
  code: String(i + 1).padStart(5, "0"),
  department_code: i < 30 ? "01" : i < 200 ? "02" : i < 295 ? "34" : "KU",
  workload: Math.round((2 + scatter(`w${i}`) * 3) * 10) / 10,
  votes: i,
}));
const departments = [
  { code: "01", name: "Maths" },
  { code: "02", name: "Compute" },
  { code: "34", name: "Electro", count: 190 },
  { code: "KU", name: null },
];
const layout = compassLayout(unpackCourses(packCourses(courses, limits, 5)), departments, limits);
const dot = (code) => layout.dots[layout.index.get(code)];
const marks = (scene, kind) => scene.marks.filter((m) => m.kind === kind);
const dotsIn = (scene) => marks(scene, "dots").reduce((n, m) => n + m.at.length / 3, 0);

test("the packed string keeps code, department, workload and whether there are enough answers for a word, or for a number", () => {
  const back = unpackCourses(packCourses(courses, limits, 5));
  assert.equal(back.length, 300);
  for (const c of courses) {
    const b = back.find((x) => x.code === c.code);
    assert.equal(b.department_code, c.department_code);
    assert.equal(b.workload, c.workload);
    assert.equal(b.answers, c.votes < 5 ? "none" : c.votes < 30 ? "small" : "enough", c.code);
    assert.ok(Math.abs(b.size - Math.sqrt(c.votes)) <= 0.5, c.code);
  }
  assert.deepEqual(unpackCourses(""), []);
});

test("a course without a workload or a department has no dot (CAT-11)", () => {
  const some = [{ ...courses[0], workload: null }, { ...courses[1], department_code: null }, courses[2]];
  assert.deepEqual(unpackCourses(packCourses(some, limits, 5)).map((c) => c.code), ["00003"]);
});

test("light, normal and heavy come from the number as shown, and the limits are data", () => {
  assert.deepEqual([3.1, 3.149, 3.15, 3.649, 3.65, 3.7].map((w) => loadOf(w, limits)), ["low", "low", "normal", "normal", "high", "high"]);
  assert.equal(loadOf(3.1, { ...limits, low_max: 3 }), "normal");
});

test("a department's part of the dial grows with its courses, KU stands before 01, together they fill the circle", () => {
  assert.deepEqual(layout.sectors.map((s) => s.code), ["KU", "01", "02", "34"]);
  const width = (i) => layout.sectors[i].to - layout.sectors[i].from;
  assert.ok(width(3) > width(2) && width(2) > width(1) && width(1) > width(0));
  assert.ok(Math.abs(layout.sectors[3].to - layout.sectors[0].from - 2 * Math.PI) < 1e-9);
  for (const d of layout.dots) assert.ok(d.az > layout.sectors[d.sector].from && d.az < layout.sectors[d.sector].to, d.code);
});

test("further out is heavier, and the scatter never leaves the decimal", () => {
  assert.ok(reach(2) < reach(3) && reach(3) < reach(4));
  assert.equal(reach(4.7), reach(5)); // clear of the numbers at the edge
  for (const d of layout.dots) assert.ok(d.r >= reach(d.workload - 0.05) && d.r <= reach(d.workload + 0.05), d.code);
});

test("the same input gives the same picture, whatever the order of the courses", () => {
  const other = compassLayout(unpackCourses(packCourses([...courses].reverse(), limits, 5)), [...departments].reverse(), limits);
  assert.deepEqual(compassScene(other, stillView(other, "desktop", "00100")), compassScene(layout, stillView(layout, "desktop", "00100")));
});

test("the picture has every course once, and no broken number", () => {
  const scene = compassScene(layout, stillView(layout, "desktop", null));
  assert.equal(dotsIn(scene), 300);
  for (const pose of [stillView(layout, "desktop", "00100", ["00100", "00200"]), stillView(layout, "phone", "00100"), stillView(layout, "phone", null)]) {
    for (const px of [0, 100, 380]) {
      const s = compassScene(layout, { ...pose, tilt: scrollTilt(scrollShare(px, pose.device), pose.device), near: { x: 0.3, y: 0.2, amount: 1 } });
      for (const m of s.marks) assert.ok((m.kind === "path" ? m.path : m.kind === "dots" ? [...m.at, ...m.m] : m.m).every(Number.isFinite));
    }
  }
  const empty = compassLayout([], [], limits);
  assert.equal(dotsIn(compassScene(empty, stillView(empty, "desktop", null))), 0);
  assert.equal(pathData([0, 1, 2.04, 1, 3, 4, 2, 1, 1, 2, 2, 3, 3, 3]), "M1 2L3 4C1 1 2 2 3 3Z");
});

test("results: the needle points at the best one, its department is black, all other dots are pale", () => {
  const view = stillView(layout, "desktop", null, ["00250", "00040"]);
  assert.deepEqual(view.needle, needleTo(layout, "00250"));
  assert.deepEqual(view.bands, [{ sector: 3, amount: 1 }]);
  const scene = compassScene(layout, view);
  const lying = marks(scene, "dots").filter((m) => m.at.length > 30);
  assert.ok(lying.length > 0 && lying.every((m) => m.alpha < 0.5));
  assert.equal(marks(scene, "text").find((m) => m.text === "34").fill, "inverse-foreground");
  assert.equal(stillView(layout, "desktop", "99999", ["00040"]).best[0].code, "00040"); // not on the dial: the next one
});

test("on a phone the chosen department lies at the bottom and has its name", () => {
  for (const code of ["00010", "00100", "00290"]) {
    const s = layout.sectors[dot(code).sector];
    const mid = (s.from + s.to) / 2 + phoneTurn(layout, code);
    assert.ok(Math.cos(mid) < -0.7, code);
  }
  const texts = marks(compassScene(layout, stillView(layout, "phone", "00250")), "text").map((m) => m.text);
  assert.ok(texts.includes("34 Electro") && !texts.includes("Compute"));
});

test("a name that does not fit on the ring is left out, its number stays", () => {
  const long = layout.sectors.map((s) => ({ ...s, name: s.code === "01" ? "Applied Mathematics and Computer Science" : s.name }));
  assert.ok(!ringNames({ ...layout, sectors: long }, 0.05).some((n) => long[n.sector].code === "01"));
  const texts = marks(compassScene({ ...layout, sectors: long }, stillView(layout, "desktop", null)), "text").map((m) => m.text);
  assert.ok(texts.includes("01") && texts.includes("Compute"));
});

/** The corners of a path, curves in eight pieces. */
function corners(path) {
  const out = [];
  for (let i = 0; i < path.length; ) {
    const op = path[i++];
    if (op < 2) out.push([path[i++], path[i++]]);
    else if (op === 2) {
      const [a, b, c, d, x, y] = path.slice(i, (i += 6));
      const [p, q] = out.at(-1);
      for (let s = 1; s <= 8; s++) {
        const [u, v] = [s / 8, 1 - s / 8];
        out.push([v ** 3 * p + 3 * v * v * u * a + 3 * v * u * u * c + u ** 3 * x, v ** 3 * q + 3 * v * v * u * b + 3 * v * u * u * d + u ** 3 * y]);
      }
    }
  }
  return out;
}
const within = ([x, y], poly) => poly.reduce((odd, [ax, ay], i) => {
  const [bx, by] = poly.at(i - 1);
  return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !odd : odd;
}, false);

test("no half of a ring is drawn over the letters of a name", () => {
  const names = { "01": "Maths", 10: "Physics", 12: "Environment", 22: "Health", 23: "Food", 25: "Aqua", 26: "Chemistry", 27: "Bio", 28: "Chem Eng", 30: "Space", 34: "Electro", 41: "Civil & Mech", 42: "Management", 46: "Wind", 47: "Energy", 62: "Engineering Tech" };
  const some = (department_code, d, n) => Array.from({ length: n }, (_, i) => ({ code: String(d * 500 + i).padStart(5, "0"), department_code, workload: 3, votes: 40 }));
  // The larger the first part (KU, no name), the further all names move along the ring: each of them passes the seam.
  for (let first = 0; first < 450; first += 25) {
    const many = [...some("KU", 99, first), ...Object.keys(names).flatMap((code, d) => some(code, d, 60))];
    const full = compassLayout(unpackCourses(packCourses(many, limits, 5)), [{ code: "KU", name: null }, ...Object.entries(names).map(([code, name]) => ({ code, name }))], limits);
    const scene = compassScene(full, stillView(full, "desktop", null));
    // The faces of the rings: outer behind, inner behind, inner in front, outer in front. The needle's pivot is small.
    const wide = (m) => Math.max(...corners(m.path).map(([x]) => x)) - Math.min(...corners(m.path).map(([x]) => x)) > 100;
    const faces = scene.marks.filter((m) => m.kind === "path" && m.fill === "card" && !m.line && wide(m));
    assert.equal(faces.length, 4);
    const front = corners(faces[2].path);
    const texts = marks(scene, "text").filter((m) => Object.values(names).includes(m.text));
    assert.ok(texts.length > 8);
    for (const t of texts) {
      if (scene.marks.indexOf(t) > scene.marks.indexOf(faces[2])) continue;
      const half = (t.text.length * 0.5 * t.size) / 2;
      for (const x of [-half, -half / 2, 0, half / 2, half]) assert.ok(!within([t.m[0] * x + t.m[4], t.m[1] * x + t.m[5]], front), `${t.text} is under the ring, first part ${first}`);
    }
  }
});

test("pointing at a dot finds its course, in every pose", () => {
  const rest = restTilt("desktop");
  for (const [x, y] of [[320, 289], [460, 200], [150, 420]]) {
    const l = lean(x, y, FRAMES.desktop);
    const view = { ...stillView(layout, "desktop", null), tip: l.tip, tilt: { outer: rest.outer + l.tilt.outer, inner: rest.inner + l.tilt.inner, card: rest.card + l.tilt.card } };
    for (const code of ["00020", "00100", "00222"]) {
      const [px, py] = pinPoint(layout, view, code);
      const at = cardPoint(view, px, py); // the head of the pin is a little above its foot
      assert.ok(at && Math.hypot(at.x - Math.sin(dot(code).az) * dot(code).r, at.y - Math.cos(dot(code).az) * dot(code).r) < 0.12, code);
      assert.equal(nearestCourse(layout, view, { x: Math.sin(dot(code).az) * dot(code).r, y: Math.cos(dot(code).az) * dot(code).r }), code);
    }
  }
  assert.equal(cardPoint(stillView(layout, "desktop", null), 5, 5), null);
});

test("while the page scrolls the outer ring lies flatter and the rings tip apart; it stops", () => {
  const at = (px) => scrollTilt(scrollShare(px, "desktop"), "desktop");
  assert.deepEqual(at(0), restTilt("desktop"));
  assert.ok(Math.abs(at(200).outer - at(0).outer - 34) < 1.5);
  assert.ok(at(200).inner < at(0).inner && at(200).card < at(0).card);
  assert.deepEqual(at(400), at(2000));
});

test("a movement takes the short way round, ends exactly, never goes past its end", () => {
  const a = stillView(layout, "desktop", "00002");
  const b = stillView(layout, "desktop", null, ["00290", "00291"]);
  assert.ok(Math.abs(shortest(0.1, 2 * Math.PI - 0.1) + 0.2) < 1e-9);
  assert.equal(blendView(a, b, 1), b);
  let way = Infinity;
  for (let p = 0; p <= 1; p += 0.1) {
    assert.ok(calm(p) >= 0 && calm(p) <= 1);
    const left = Math.abs(shortest(blendView(a, b, calm(p)).needle.az, b.needle.az));
    assert.ok(left <= way);
    way = left;
  }
  const half = blendView(a, b, 0.5);
  assert.equal(half.pale, 0.5);
  assert.deepEqual(half.best.map((x) => x.amount), [0.5, 0.5]);
  assert.ok(sameView(b, { ...b }) && !sameView(half, b));
});
