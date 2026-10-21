import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Temporary, version-pinned mitigation for GHSA-vfj7-8cjw-p6xm.
// Keep the original package version/advisory visible; never silently patch new code.
const directory = new URL("../node_modules/braces/", import.meta.url);
const manifest = new URL("package.json", directory);
const checkOnly = process.argv.includes("--check");
const lock = JSON.parse(
  readFileSync(new URL("../package-lock.json", import.meta.url), "utf8"),
);
const copies = Object.entries(lock.packages).filter(([path]) =>
  path.endsWith("node_modules/braces"),
);
if (
  copies.length !== 1 ||
  copies[0][0] !== "node_modules/braces" ||
  copies[0][1].version !== "3.0.3"
) {
  throw new Error(
    "The braces dependency graph changed. Review coverage of the security patch.",
  );
}
if (!existsSync(manifest)) {
  if (!checkOnly && /\bdev\b/.test(process.env.npm_config_omit ?? ""))
    process.exit(0);
  throw new Error(
    "Install development dependencies before building the frontend.",
  );
}
if (JSON.parse(readFileSync(manifest, "utf8")).version !== "3.0.3") {
  throw new Error(
    "Review the braces security patch before changing its version.",
  );
}
const guard =
  "    if (level > 128) throw new SyntaxError('Brace nesting exceeds safety limit (128).');\n";
const patches = [
  [
    "parse",
    "e572166565f15fa6ad9865ae49d678218e32aabfd1b3720f6d0d43d39800d310",
    [
      [
        "      stack.push(block);",
        "      if (stack.length >= 128) throw new SyntaxError('Brace nesting exceeds safety limit (128).');\n      stack.push(block);",
        2,
      ],
    ],
  ],
  [
    "compile",
    "dc98f22eee3d511785d92a00758d5f0d48efed5f5813bdecc2de430c529b5c9f",
    [
      [
        "  const walk = (node, parent = {}) => {\n",
        "  const walk = (node, parent = {}, level = 0) => {\n" + guard,
        1,
      ],
      ["walk(child, node)", "walk(child, node, level + 1)", 1],
    ],
  ],
  [
    "expand",
    "41ccc196ebfa7b7781a634e721eb744e4e7bcb54cba427a7e3d6806a1b9e58f7",
    [
      [
        "  const walk = (node, parent = {}) => {\n",
        "  const walk = (node, parent = {}, level = 0) => {\n" + guard,
        1,
      ],
      ["walk(child, node)", "walk(child, node, level + 1)", 1],
    ],
  ],
  [
    "stringify",
    "379f22d77bfa1478341ccd49c5e4267464aabcbba03558bab332aac23fc6f23a",
    [
      [
        "  const stringify = (node, parent = {}) => {\n",
        "  const stringify = (node, parent = {}, level = 0) => {\n" + guard,
        1,
      ],
      ["stringify(child)", "stringify(child, {}, level + 1)", 1],
    ],
  ],
];
const hash = (text) => createHash("sha256").update(text).digest("hex");
function transform(text, replacements, reverse = false) {
  for (const [before, after, count] of replacements) {
    const from = reverse ? after : before;
    const to = reverse ? before : after;
    if (text.split(from).length - 1 !== count)
      throw new Error("Unexpected braces source; patch aborted.");
    text = text.split(from).join(to);
  }
  return text;
}
// Validate every source before writing any file. Reruns verify the entire patched
// content by reconstructing the hash-pinned upstream source, not just a marker.
const pending = [];
for (const [name, expectedHash, replacements] of patches) {
  const path = new URL(`lib/${name}.js`, directory);
  const current = readFileSync(path, "utf8").replace(/\r\n/g, "\n");
  if (hash(current) === expectedHash) {
    if (checkOnly)
      throw new Error(
        "braces is unpatched. Run: node scripts/braces-security-patch.mjs",
      );
    pending.push([path, transform(current, replacements)]);
  } else {
    const original = transform(current, replacements, true);
    if (
      hash(original) !== expectedHash ||
      transform(original, replacements) !== current
    ) {
      throw new Error(
        `Unexpected braces content: ${fileURLToPath(path)}. Patch review required.`,
      );
    }
  }
}
for (const [path, content] of pending) writeFileSync(path, content);
console.log(
  `braces 3.0.3 depth mitigation ${checkOnly ? "verified" : "applied/verified"}.`,
);
