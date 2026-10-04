import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import {
  cpSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const require = createRequire(import.meta.url);
const braces = require("braces");
const root = new URL("../", import.meta.url);

for (const method of ["parse", "compile", "expand", "stringify", "create"]) {
  for (const [open, close] of [
    ["{", "}"],
    ["(", ")"],
    ["{(", ")}"],
  ]) {
    test(`${method} rejects deeply nested ${open} before stack exhaustion`, () => {
      const pattern = open.repeat(2000) + "a" + close.repeat(2000);
      const script = `const b=require('braces');try{b[${JSON.stringify(method)}](${JSON.stringify(pattern)});process.exit(2)}catch(e){if(e.name!=='SyntaxError'||!e.message.includes('safety limit'))throw e}`;
      const result = spawnSync(
        process.execPath,
        ["--stack_size=256", "-e", script],
        {
          cwd: root,
          encoding: "utf8",
          timeout: 5000,
        },
      );
      assert.equal(result.error, undefined);
      assert.equal(result.status, 0, result.stderr);
    });
  }
}

for (const method of ["compile", "expand", "stringify"]) {
  test(`${method} also bounds caller-provided AST depth`, () => {
    let node = { type: "text", value: "a" };
    for (let n = 0; n < 500; n++)
      node = { type: "brace", commas: 1, nodes: [node] };
    const ast = { type: "root", nodes: [node] };
    assert.throws(() => braces[method](ast), {
      name: "SyntaxError",
      message: /safety limit/,
    });
  });
}

test("unclosed nested blocks cannot bypass the parser guard", () => {
  assert.throws(() => braces.parse("{".repeat(2000)), /safety limit/);
  assert.throws(() => braces.parse("(".repeat(2000)), /safety limit/);
});

test("regular expansion, ranges, options and parsed ASTs remain compatible", () => {
  assert.deepEqual(braces.expand("src/**/*.{ts,tsx}"), [
    "src/**/*.ts",
    "src/**/*.tsx",
  ]);
  assert.deepEqual(braces.expand("{a,{b,c}}"), ["a", "b", "c"]);
  assert.deepEqual(braces.expand("item-{1..3}"), [
    "item-1",
    "item-2",
    "item-3",
  ]);
  assert.deepEqual(braces.expand("{a,a,}", { nodupes: true, noempty: true }), [
    "a",
  ]);
  assert.equal(braces.compile("src/*.{js,ts}"), "src/*.(js|ts)");
  assert.equal(braces.stringify(braces.parse("a/{b,c}/d")), "a/{b,c}/d");
  assert.deepEqual(braces.expand("\\{a,b\\}"), ["{a,b}"]);
  assert.equal(
    braces.stringify(braces.parse('"' + "{".repeat(2000) + '"')),
    "{".repeat(2000),
  );
  assert.throws(() => braces.expand("{1..10000}"), /range limit/);
  assert.equal(
    braces.stringify(braces.parse("{".repeat(100) + "a" + "}".repeat(100))),
    "{".repeat(100) + "a" + "}".repeat(100),
  );
});

test("transitive glob consumers retain expected behavior", () => {
  const micromatch = require("micromatch");
  assert.deepEqual(micromatch(["a.ts", "b.tsx", "c.css"], "*.{ts,tsx}"), [
    "a.ts",
    "b.tsx",
  ]);
  const glob = require("fast-glob");
  assert.ok(
    glob.sync("src/**/*.{ts,tsx}", { cwd: fileURLToPath(root) }).length > 0,
  );
});

test("patch verification is repeatable and rejects modified dependency code", () => {
  const directory = mkdtempSync(join(tmpdir(), "helix-braces-test-"));
  try {
    cpSync(
      new URL("package-lock.json", root),
      join(directory, "package-lock.json"),
    );
    mkdirSync(join(directory, "scripts"));
    cpSync(
      new URL("braces-security-patch.mjs", import.meta.url),
      join(directory, "scripts/patch.mjs"),
    );
    mkdirSync(join(directory, "node_modules"));
    cpSync(
      new URL("node_modules/braces", root),
      join(directory, "node_modules/braces"),
      { recursive: true },
    );
    const run = (...args) =>
      spawnSync(
        process.execPath,
        [join(directory, "scripts/patch.mjs"), ...args],
        { encoding: "utf8", timeout: 5000 },
      );
    assert.equal(run().status, 0);
    assert.equal(run("--check").status, 0);
    const source = join(directory, "node_modules/braces/lib/compile.js");
    writeFileSync(
      source,
      readFileSync(source, "utf8") + "\n// unexpected modification\n",
    );
    assert.notEqual(run("--check").status, 0);
    assert.notEqual(run().status, 0);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
