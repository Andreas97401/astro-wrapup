// Regression (08/12/2026): the exported video showed two shadows under Astro, one glued to the jumping body.
// Every canvas drawing that adds its own ground shadow must ask drawAstro not to draw another.
import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs";
const src = fs.readFileSync(new URL("../src/template.html", import.meta.url), "utf8");
test("une seule ombre sous Astro dans l'export", () => {
  for (const name of ["drawCard", "drawScene"]) {
    const body = src.slice(src.indexOf(`function ${name}(`), src.indexOf("\nfunction ", src.indexOf(`function ${name}(`) + 10));
    const sols = (body.match(/drawSol\(/g) || []).length + (body.match(/x\.ellipse\(W \/ 2/g) || []).length;
    assert.equal(sols, 1, `${name} dessine ${sols} ombres au sol`);
    assert.match(body, /drawAstro\([^;]*,\s*false\)/, `${name} doit appeler drawAstro sans son ombre`);
  }
});
