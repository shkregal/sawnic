// Run node scripts/release-notes.mjs 0.7.0 to print the opening section of
// the GitHub release. The localized list stays out of the public Markdown.
import { readFileSync } from "node:fs";
import { releases } from "../src/releaseHistory.js";

const version = process.argv[2] ?? JSON.parse(
	readFileSync(new URL("../package.json", import.meta.url), "utf8"),
).version;
const entry = releases.find((item) => item.version === version);
if (!entry) throw Error("Missing release notes for " + version);
const bullets = (lang) => entry[lang].map((line) => "- " + line).join("\n");
console.log("## What’s new\n\n" + bullets("en") + "\n\n<!-- sawnic:ru\n" + bullets("ru") + "\n-->");
