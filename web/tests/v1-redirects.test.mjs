// v1 /browse → /search mapping (02-architecture §12.1, SRCH-07). Inputs are real v1 query strings.
import { test } from "node:test";
import assert from "node:assert/strict";
import { browseToSearch } from "../lib/v1-redirects.ts";

const go = (qs) => browseToSearch(new URLSearchParams(qs));

test("the default browse link maps to the language filters", () => {
  assert.equal(go("dk=language&eng=language"), "/search?lang=Danish&lang=English");
});

test("no query, or only unknown pairs, gives plain /search", () => {
  assert.equal(go(""), "/search");
  assert.equal(go("nonsense=nothing&constructor=language&language=constructor"), "/search");
});

test("course types, including the ones the old form never offered", () => {
  assert.equal(go("beng=course_type&bsc=course_type&msc=course_type&phd=course_type"), "/search?level=BEng&level=BSc&level=MSc&level=PhD");
});

test("periods, including July and August", () => {
  const url = go("autumn=semester_period&jan=semester_period&jul=semester_period&aug=semester_period&jun=semester_period&spring=semester_period");
  assert.equal(url, "/search?period=autumn&period=jan&period=jul&period=aug&period=jun&period=spring");
});

test("timetable blocks become the autumn and spring slots of that block", () => {
  assert.equal(go("Mon 8-12=timetable"), "/search?slot=E1A&slot=F1A");
  assert.equal(go("Thu 13-17=timetable"), "/search?slot=E1B&slot=F1B");
  assert.equal(go("Tue 18-22=timetable"), "/search?slot=E7&slot=F7");
  assert.equal(new URL(go("Wed 13-17=timetable"), "http://x").searchParams.getAll("slot").join(), "E5B,F5B");
});

test("3-week courses map to the three-week periods; offschedule has no equivalent", () => {
  assert.equal(go("3-week=timetable"), "/search?period=jan&period=jun&period=jul&period=aug");
  assert.equal(go("offschedule=timetable"), "/search");
});

test("exact blocks and three-week windows from time_of_week", () => {
  assert.equal(go("F2A=time_of_week&E7=time_of_week&W3july=time_of_week"), "/search?slot=F2A&slot=E7&period=jul");
});

test("exam type, grade type, campus and institute", () => {
  assert.equal(
    go("written=exam_type&reporthandin=exam_type&passfail=gradetype&ballerup=campus&elsewhere=campus&02=institute&KU=institute"),
    "/search?exam=Written&exam=Report&scale=pass%2Ffail&campus=Ballerup&campus=Other&dept=02",
  );
});

test("filters with no equivalent are dropped, the rest survive", () => {
  assert.equal(go("BSC_CE1=study_lines&digitalaid=aid&internal=examiner&bsc=course_type&13week=course_duration"), "/search?level=BSc");
});

test("duplicates are removed and URL order is kept", () => {
  assert.equal(go("eng=language&eng=language&dk=language"), "/search?lang=English&lang=Danish");
});

test("sorting: v1's best-first numeric sorts are descending, sort_reverse flips them", () => {
  assert.equal(go("eng=language&sort_by=rating"), "/search?lang=English&sort=rating&order=desc");
  assert.equal(go("eng=language&sort_by=rating&sort_reverse=true"), "/search?lang=English&sort=rating");
  assert.equal(go("sort_by=name"), "/search?sort=title");
  assert.equal(go("sort_by=name&sort_reverse=true"), "/search?sort=title&order=desc");
  assert.equal(go("sort_by=grade"), "/search?sort=avg_grade&order=desc");
  assert.equal(go("sort_by=fail"), "/search?sort=fail_pct&order=desc");
});

test("the default sort (by course number) stays out of the URL unless reversed", () => {
  assert.equal(go("eng=language&sort_by=id"), "/search?lang=English");
  assert.equal(go("eng=language&sort_by=id&sort_reverse=true"), "/search?lang=English&sort=code&order=desc");
  assert.equal(go("sort_by=signups"), "/search"); // no equivalent sort key
});
