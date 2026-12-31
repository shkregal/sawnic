import { test } from "node:test";
import assert from "node:assert/strict";
import { catalog } from "./library.js";
import {
	duplicateName,
	playlistLimit,
	playlistMatches,
	toggleTrack,
} from "./playlists.js";

test("playlist search combines fields, keeps selection order and stops at the limit", () => {
	const db = catalog({
		tracks: [
			{ remote: "a", name: "День", artist: "Moon", album: "Sky" },
			{ remote: "b", name: "Sky", artist: "Stars", album: "Night" },
			{ remote: "c", name: "Sky", artist: "Moon" },
		],
	});
	assert.deepEqual(playlistMatches(db, db.ids, "   sky ДЕНЬ moon ", 3), [0]);
	assert.deepEqual(playlistMatches(db, [2, 0], "sky", 2), [2, 0]);
	assert.deepEqual(playlistMatches(db, db.ids, " ", 2), [0, 1]);
	const next = catalog({ tracks: [db.library[1]] }, db);
	assert.deepEqual(playlistMatches(next, next.ids, "sky", 5), [1]);
});

test("deselecting and reselecting appends once, even at the initial selection limit", () => {
	const ids = Array.from({ length: playlistLimit }, (_, i) => i);
	assert.equal(toggleTrack(ids, playlistLimit), ids);
	const removed = toggleTrack(ids, 0);
	assert.deepEqual(toggleTrack(removed, 0), [...ids.slice(1), 0]);
	assert.equal(ids[0], 0);
});

test("playlist names ignore case, whitespace, deleted lists and the current list on rename", () => {
	const lists = [
		{ key: "a", title: "Треки" },
		{ key: "b", title: "Old", hidden: true },
	];
	assert.ok(duplicateName(lists, "   трЕКИ "));
	assert.ok(!duplicateName(lists, "Треки", "a"));
	assert.ok(!duplicateName(lists, "Old"));
});
