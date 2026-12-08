// The visit counter lives on the public site only: the page written on someone's computer never calls anything.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { render } from "../src/render.mjs";
import { demoStats } from "../src/demo.mjs";

test("the local page has no counter and no outside request", () => {
  const y = new Date().getFullYear();
  const html = render({ year: y, lang: "fr", source: "claude", sources: { claude: demoStats(y, "claude") }, generated: Date.now() });
  assert.ok(!/goatcounter|new Image\(\)\.src="https/.test(html));
});

test("the public site counts one visit, skipped off github.io, in automated browsers and with Do Not Track", () => {
  for (const f of ["docs/index.html", "docs/demo.html"]) {
    const html = fs.readFileSync(f, "utf8");
    assert.equal(html.split("goatcounter.com/count").length - 1, 1, f);
    assert.ok(html.includes('h.slice(-10)!==".github.io"'), f);
    assert.match(html, /navigator\.webdriver/);
    assert.match(html, /doNotTrack/);
  }
});
