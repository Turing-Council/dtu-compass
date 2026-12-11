// CRS-12: what students search for ("02105 grades", "02105 karakterer") and the JSON-LD we emit.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dictionaries, localePath } from "../lib/i18n.ts";
import { breadcrumbLd, organizationLd } from "../lib/json-ld.ts";

const heading = "02105 Algorithms and Data Structures 1";

test("the course title carries code, name and grades + evaluations, in both languages", () => {
  assert.equal(dictionaries.en.seo.courseTitle(heading), `${heading}: grades and evaluations`);
  assert.match(dictionaries.da.seo.courseTitle(heading), /^02105 .*: karakterer og evalueringer$/);
});

test("the course description names code, title, grades and evaluations", () => {
  assert.match(dictionaries.en.course.metaDescription("02105", "Algorithms", "5 ECTS", "Text."), /Grades, evaluations .*02105 Algorithms/);
  assert.match(dictionaries.da.course.metaDescription("02105", "Algoritmer", "5 ECTS", "Tekst."), /Karakterer, evalueringer .*02105 Algoritmer/);
});

test("Organization is Turing Council and has no SearchAction", () => {
  const o = organizationLd("https://compass.example");
  assert.equal(o["@type"], "Organization");
  assert.equal(o.name, "Turing Council");
  assert.equal(o.logo, "https://compass.example/icon-512.png");
  assert.ok(!JSON.stringify(o).includes("SearchAction"));
});

test("BreadcrumbList is DTU Compass > course > year, with absolute, locale-prefixed URLs", () => {
  const b = breadcrumbLd("https://compass.example", (p) => localePath("da", p), [
    { name: "02105 Algoritmer", path: "/course/02105" },
    { name: "2024-2025", path: "/course/02105/2024-2025" },
  ]);
  assert.deepEqual(
    b.itemListElement.map((i) => [i.position, i.name, i.item]),
    [
      [1, "DTU Compass", "https://compass.example/da"],
      [2, "02105 Algoritmer", "https://compass.example/da/course/02105"],
      [3, "2024-2025", "https://compass.example/da/course/02105/2024-2025"],
    ],
  );
});
