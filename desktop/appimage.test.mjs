import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import afterPack from "../linux-appimage.cjs";

test(
	"an extracted AppImage can still launch audio helpers after a second instance exits",
	{
		skip: process.platform !== "linux",
	},
	async (t) => {
		const root = mkdtempSync(join(tmpdir(), "sawnic appimage "));
		t.after(() => rmSync(root, { recursive: true, force: true }));
		const source = join(root, "appimage_extracted_fixture");
		mkdirSync(source);
		await afterPack({
			electronPlatformName: "linux",
			appOutDir: source,
			packager: { executableName: "sawnic" },
		});
		// Simulate the AppImage runtime unlinking the shared executable. The
		// already-running process must be able to start another copy by path.
		writeFileSync(
			join(source, "sawnic"),
			`#!/bin/bash
set -e
if [[ "$1" == "--audio-helper" ]]; then echo "audio started"; exit; fi
[[ "$APPDIR" != "$SHARED" && "$*" == *"--autostart"* ]]
rm -- "$SHARED/sawnic"
"$APPDIR/sawnic" --audio-helper
`,
			{ mode: 0o755 },
		);
		const output = execFileSync(join(source, "AppRun"), ["--autostart"], {
			env: {
				...process.env,
				APPDIR: source,
				APPIMAGE: join(root, "example.AppImage"),
				SHARED: source,
			},
			encoding: "utf8",
		});
		assert.equal(output.trim(), "audio started");
		assert.deepEqual(readdirSync(root), ["appimage_extracted_fixture"]);
	},
);
