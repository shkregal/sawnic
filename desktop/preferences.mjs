import { readFileSync } from "node:fs";
import { closePreferences } from "./windowClose.mjs";

export function readPreferences(file) {
	let saved;
	try {
		saved = JSON.parse(readFileSync(file, "utf8"));
	} catch (error) {
		// A missing file is a new profile. Don't enable sharing on a read error.
		saved = error.code === "ENOENT" ? {} : null;
	}
	if (!saved || typeof saved !== "object" || Array.isArray(saved))
		return { ...closePreferences(), discord: false };
	return {
		...closePreferences(saved),
		startMinimized:
			typeof saved.startMinimized === "boolean"
				? saved.startMinimized
				: undefined,
		discord: saved.discord === undefined || saved.discord === true,
	};
}
