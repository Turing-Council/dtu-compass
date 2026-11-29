import { test } from "node:test";
import assert from "node:assert/strict";
import { plainText } from "../lib/plain-text.ts";

test("plainText strips tags and decodes entities once", () => {
  assert.equal(plainText("<p>Users &amp; Design</p>"), "Users & Design");
  assert.equal(plainText("<p>a &lt;b&gt; &quot;c&quot;</p><script>x()</script>"), 'a <b> "c"');
  assert.equal(plainText("<p>literal &amp;lt;</p>"), "literal &lt;");
  assert.equal(plainText(null), "");
});

test("plainText truncates after decoding, on a word boundary", () => {
  const out = plainText("<p>Design, Users &amp; Machines and more words here</p>", 24);
  assert.equal(out, "Design, Users &…"); // never cut inside "&amp;"
});
