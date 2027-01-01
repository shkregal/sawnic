import { test } from "node:test";
import assert from "node:assert/strict";
import { duration, moreAlbums, shuffled } from "../android/albums.js";
import { catalog, makeMix } from "./library.js";

test("Album suggestions use the album artist and exclude the open release", () => {
	const db = catalog({
		tracks: [
			{
				remote: "a",
				albumKey: "first",
				artist: "Guest",
				albumArtist: "Main",
				seconds: 32,
			},
			{ remote: "b", albumKey: "second", artist: "Main", seconds: 100 },
			{ remote: "c", albumKey: "second", artist: "Guest", albumArtist: "Main" },
			{ remote: "d", albumKey: "other", artist: "Guest" },
		],
	});
	assert.deepEqual(moreAlbums(db, db.library[0]), [1]);
	assert.match(duration([0], db.library, "en"), /32 seconds/);
	assert.match(duration([0, 1], db.library, "ru"), /2 минуты/);
	assert.equal(duration([2], db.library, "en"), "");
	const ids = Object.freeze([0, 1, 2, 3]);
	assert.deepEqual(shuffled(ids).sort(), [...ids]);
});

test("The four home mixes keep the desktop order and use eligible tracks", () => {
	const db = catalog({
		tracks: [
			{
				remote: "a",
				albumKey: "old",
				plays: 3,
				liked: "2026-01-02",
				added: "2026-01-02",
			},
			{ remote: "b", albumKey: "new", added: "2026-01-03" },
		],
	});
	const mixes = [0, 1, 2, 3].map((k) => makeMix(db, k, db.favs, db.recent));
	assert.deepEqual(
		mixes.map((m) => m.nameKey),
		["yourMix", "discover", "onRepeat", "fresh"],
	);
	assert.deepEqual(mixes[1].ids, [1]);
	assert.deepEqual(mixes[2].ids, [0]);
	assert.deepEqual(mixes[3].ids, [1, 0]);
});

test("A server removal keeps the playing song reachable without restoring it to browse results", async () => {
	const { playingTrack, refreshPages } = await import("../android/albums.js");
	const before = catalog({
		tracks: [
			{ remote: "a", name: "A", albumKey: "one" },
			{ remote: "b", name: "B", albumKey: "two" },
			{ remote: "c", name: "C", albumKey: "two" },
		],
	});
	const next = catalog(
		{ tracks: [{ remote: "c", name: "C", albumKey: "two" }] },
		before,
	);
	assert.equal(playingTrack(next, "a").name, "A");
	assert.equal(playingTrack(next, "a").removed, true);
	const reopened = catalog({ tracks: [{ remote: "c", name: "C" }] });
	assert.deepEqual(playingTrack(reopened, "a", before.library[0]), {
		...before.library[0],
		removed: true,
	});
	assert.equal(playingTrack(next, "c"), next.library[2]);
	assert.deepEqual(next.toIds(["a", "b", "c"]), [2]);
	assert.deepEqual(
		refreshPages(
			[
				{ key: "home" },
				{ key: "album", record: 0, ids: [0] },
				{ key: "group", ids: [0, 2, 1, 2] },
				{ key: "album", record: 1, ids: [1, 2] },
			],
			next,
		),
		[
			{ key: "home" },
			{ key: "albums" },
			{ key: "group", ids: [2, 2] },
			{ key: "album", record: 2, ids: [2] },
		],
	);
});

test("Mobile playlist removals address the right duplicate after a sync, search and reverse sort", async () => {
	const { refreshPages } = await import("../android/albums.js");
	const { browseIndex, browseRows } = await import("./browse.js");
	const first = catalog({ tracks: [
		{ remote: "a", name: "One", genre: "Indie" },
		{ remote: "b", name: "Two", genre: "Jazz" },
	] });
	const db = catalog({ tracks: [
		{ remote: "a", name: "One", genre: "Indie" },
		{ remote: "c", name: "Three", genre: "Indie" },
	] }, first);
	const [list, genre, radio] = refreshPages([
		{ listKey: "list", entries: ["a", "missing", "b", "c", "a"] },
		{ kind: "genre", groupId: "Indie" },
		{ kind: "radio", groupId: "b" },
	], db);
	const index = browseIndex(db, "list", list.ids);
	const rows = browseRows(index, { order: "playlistOrder", search: "one", reverse: true });
	assert.deepEqual(rows.map((row) => list.positions[row.position]), [4, 0]);
	assert.deepEqual(genre.ids, [0, 2]);
	assert.deepEqual(radio, { key: "library" });
});
