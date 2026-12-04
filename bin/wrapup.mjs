#!/usr/bin/env node
// Astro Wrap-Up launcher. Kept to old syntax on purpose, so an old Node says why instead of a syntax error.
var major = Number(process.versions.node.split(".")[0]);
if (major < 18) {
  console.error("\n  Astro Wrap-Up needs Node 18 or newer (you have " + process.version + "). Get it at https://nodejs.org\n");
  process.exit(1);
}
import("../src/cli.mjs").then(function (m) { return m.run(); });
