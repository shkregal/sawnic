import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { newer, selectRelease } from "../desktop/updates.mjs";
import { releases, releaseChanges, releaseHistory } from "./releaseHistory.js";

test("bundled notes are short, bilingual, unique and newest first", () => {
	for (const [i, entry] of releases.entries()) {
		assert.ok(newer(entry.version, releases[i + 1]?.version ?? "0.0.0"));
		assert.equal(entry.ru.length, entry.en.length);
		assert.ok(entry.ru.length > 0 && entry.ru.length <= 4);
		for (const item of [...entry.ru, ...entry.en]) {
			assert.ok(item.trim() && item.length <= 240 && !/[<>\n]/.test(item));
		}
	}
});

test("GitHub release text round-trips both languages for a newer client", () => {
	const script = fileURLToPath(new URL("../scripts/release-notes.mjs", import.meta.url));
	const latest = releases[0];
	const body = execFileSync(process.execPath, [script, latest.version], { encoding: "utf8" });
	const result = selectRelease([{ tag_name: "v" + latest.version, body }], "0.5.0");
	assert.deepEqual(result.notes, { en: latest.en, ru: latest.ru });
	assert.deepEqual(releaseChanges(result, "ru"), latest.ru);
	assert.deepEqual(releaseChanges(result, "en"), latest.en);
});

test("only the chosen stable release contributes notes, never the download instructions", () => {
	const result = selectRelease([
		{ tag_name: "v1.0.0", body: "## What's new\r\n- **New** [player](https://example.org)\r\n## Install\r\n- Run installer" },
		{ tag_name: "v2.0.0", draft: true, body: "## What’s new\n- draft" },
		{ tag_name: "v1.1.0", prerelease: true, body: "## What’s new\n- prerelease" },
		{ tag_name: "v0.9.9", body: "## What's new\n- older" },
	], "0.6.9");
	assert.deepEqual(result.notes, { en: ["New player"] });
	assert.deepEqual(releaseChanges(result, "ru"), ["New player"]);
});

test("ignore markup and cap each translated list, even for malformed release descriptions", () => {
	const body = "## Что нового\n- <img>\n- " + "x".repeat(241) + "\n- A\n* B\n- C\n- D\n- E";
	assert.deepEqual(selectRelease([{ tag_name: "v1.0.0", body }], "0.6.9").notes, {
		ru: ["A", "B", "C", "D"],
	});
	for (const empty of [null, {}, "## Install\n- Run installer", "## What’s new"]) {
		const result = selectRelease([{ tag_name: "v9.0.0", body: empty }], "0.6.9");
		assert.deepEqual(result, { status: "available", tag: "v9.0.0" });
		assert.deepEqual(releaseChanges(result, "en"), []);
	}
});

test("offline history excludes future versions and never repeats the installed version", () => {
	const offline = releaseHistory("0.6.8", undefined, "ru");
	assert.equal(offline[0].version, "0.6.8");
	assert.deepEqual(releaseHistory("0.6.8", { tag: "v0.6.8" }, "ru"), offline);
	assert.deepEqual(releaseHistory("", {}, "en"), []);
	const available = releaseHistory("0.6.8", { tag: "v0.6.9" }, "ru");
	assert.equal(available[0].version, "0.6.9");
	assert.deepEqual(available[0].changes, releases.find((r) => r.version === "0.6.9").ru);
	assert.deepEqual(available.slice(1), offline);
	const future = releaseHistory("0.6.8", { tag: "v9.0.0", notes: { en: ["Future"] } }, "ru");
	assert.deepEqual(future, [{ version: "9.0.0", changes: ["Future"] }, ...offline]);
});
