import { test } from "node:test";
import assert from "node:assert/strict";
import { readSort, sortQuery, sortSaved } from "../lib/saved-sort.ts";

const c = (code, over = {}) => ({ code, title: code, students_per_term: 10, avg_grade: null, fail_pct: null, rating: null, workload: null, best_value: null, ects: 5, ...over });
const codes = (list) => list.map((x) => x.code);
const order = (query) => readSort(new URLSearchParams(query));

test("readSort: the address says the order, and anything unknown is last saved", () => {
  assert.deepEqual(order(""), { sort: "saved", reversed: false });
  assert.deepEqual(order("sort=nonsense&order=up"), { sort: "saved", reversed: false });
  assert.deepEqual(order("sort=avg_grade"), { sort: "avg_grade", reversed: false });
  assert.deepEqual(order("sort=avg_grade&order=desc"), { sort: "avg_grade", reversed: false });
  assert.deepEqual(order("sort=avg_grade&order=asc"), { sort: "avg_grade", reversed: true });
  assert.deepEqual(order("order=asc"), { sort: "saved", reversed: true });
  assert.deepEqual(order("sort=best_value&order=asc"), { sort: "best_value", reversed: false });
});

test("sortQuery and readSort are each other's opposite", () => {
  assert.equal(sortQuery({ sort: "saved", reversed: false }), "");
  assert.equal(sortQuery({ sort: "fail_pct", reversed: false }), "?sort=fail_pct");
  assert.equal(sortQuery({ sort: "fail_pct", reversed: true }), "?sort=fail_pct&order=desc");
  for (const sort of ["saved", "students_per_term", "avg_grade", "fail_pct", "rating", "workload", "ects", "title", "code"])
    for (const reversed of [false, true]) assert.deepEqual(order(sortQuery({ sort, reversed }).slice(1)), { sort, reversed }, `${sort} ${reversed}`);
});

test("sortSaved: missing values come last both ways, equal values go by students per term, then code", () => {
  const list = [c("00005"), c("00004", { avg_grade: 7 }), c("00003", { avg_grade: 9 }), c("00002", { avg_grade: 7, students_per_term: 99 }), c("00001", { avg_grade: 7 })];
  assert.deepEqual(codes(sortSaved(list, { sort: "avg_grade", reversed: false })), ["00003", "00002", "00001", "00004", "00005"]);
  assert.deepEqual(codes(sortSaved(list, { sort: "avg_grade", reversed: true })), ["00002", "00001", "00004", "00003", "00005"]);
});

test("sortSaved: last saved is the list as it is, reversed is first saved; codes and titles sort as words", () => {
  const list = [c("00002", { title: "Øl" }), c("KU181", { title: "Zebra" }), c("00001", { title: "Algebra" })];
  assert.deepEqual(codes(sortSaved(list, { sort: "saved", reversed: false })), ["00002", "KU181", "00001"]);
  assert.deepEqual(codes(sortSaved(list, { sort: "saved", reversed: true })), ["00001", "KU181", "00002"]);
  assert.deepEqual(codes(sortSaved(list, { sort: "code", reversed: false })), ["00001", "00002", "KU181"]);
  assert.deepEqual(codes(sortSaved(list, { sort: "code", reversed: true })), ["KU181", "00002", "00001"]);
  assert.deepEqual(codes(sortSaved(list, { sort: "title", reversed: false }, "da")), ["00001", "KU181", "00002"], "Ø sorts after Z in Danish");
});
