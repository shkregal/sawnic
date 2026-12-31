import test from "node:test";
import assert from "node:assert/strict";
import { artistAlbums, monogram } from "./artists.js";

test("Artist albums keep track IDs, group by album ID and show newer releases first", () => {
	const tracks = [
		{ album: "Echo", albumKey: "older", year: 2021 },
		{ album: "Echo", albumKey: "reissue", year: 2026 },
		{ album: "Echo", albumKey: "older", year: 2021 },
		{ album: "No date", albumKey: "unknown" },
		{ album: "", albumKey: "missing" },
		{ album: "Other artist", albumKey: "elsewhere", year: 2026 },
	];
	const ids = [3, 2, 1, 0, 4];
	assert.deepEqual(artistAlbums(ids, tracks), [1, 2, 3]);
	assert.deepEqual(ids, [3, 2, 1, 0, 4]);
	assert.deepEqual(artistAlbums([], tracks), []);
});
test("Missing artist images use initials without punctuation or album names", () => {
	assert.equal(monogram("Mira Lane"), "ML");
	assert.equal(monogram("Звёздная Грань"), "ЗГ");
	assert.equal(monogram("$uicideboy$"), "U");
	assert.equal(monogram("  —  "), "♪");
});

import { catalog } from "./library.js";
import { browseIndex, browseResults } from "./browse.js";

test("Cached Navidrome duets link both artists, with no duplicate songs or joint artist tile", () => {
	const db = catalog({
		tracks: [
			{
				remote: "hit",
				name: "Ожоги",
				artist: "Boulevard Depo • IC3PEAK",
				artistKey: "d",
				album: "duet",
				plays: 6,
			},
			{
				remote: "solo",
				artist: "IC3PEAK",
				artistKey: "ice",
				album: "a",
				plays: 3,
			},
			{
				remote: "single",
				artist: "Boulevard Depo",
				artistKey: "d",
				album: "b",
				plays: 1,
			},
			{ remote: "group", artist: "AC/DC & Friends, Inc.", artistKey: "band" },
		],
	});
	assert.equal(db.artists.length, 3);
	assert.deepEqual(
		db.library[0].credits.map((t) => t.artistKey),
		["d", "ice"],
	);
	assert.equal(db.artistByKey.get("d").artist, "Boulevard Depo");
	assert.deepEqual(db.artistTracks("ice"), [0, 1]);
	assert.deepEqual(db.artistTracks("d"), [0, 2]);
	assert.deepEqual(db.ids, [0, 1, 2, 3]);
	const index = browseIndex(db, "artists", db.artists);
	assert.deepEqual(browseResults(index, { order: "top", search: "ic3" }), [
		"ice",
	]);
	assert.equal(index.rows.find((r) => r.id === "ice").plays, 9);
	assert.equal(db.library[3].credits.length, 1);
});
test("Structured artist IDs win over display punctuation, preserving namesakes and guest-only artists", () => {
	const db = catalog({
		tracks: [
			{
				remote: "a",
				artist: "One & Two",
				artistKey: "one",
				artists: [
					{ id: "one", name: "One" },
					{ id: "two", name: "Two" },
					{ id: "two", name: "Two" },
				],
			},
			{ remote: "b", artist: "Two", artistKey: "other" },
			{
				remote: "c",
				artist: "Duo • Band",
				artistKey: "band",
				artists: [{ id: "band", name: "Duo • Band" }],
			},
		],
	});
	assert.equal(db.library[0].credits.length, 2);
	assert.deepEqual(db.artistTracks("two"), [0]);
	assert.deepEqual(db.artistTracks("other"), [1]);
	assert.equal(db.library[2].credits.length, 1);
	assert.equal(db.artists.length, 4);
});

test("Album and song credits are independent and repeat artists count only once", () => {
	const db = catalog({
		tracks: [
			{
				remote: "hit",
				name: "Ожоги",
				artist: "Boulevard Depo • IC3PEAK",
				artistKey: "d",
				artists: [
					{ id: "d", name: "Boulevard Depo" },
					{ id: "ice", name: "IC3PEAK" },
				],
				albumArtists: [{ id: "d", name: "Boulevard Depo" }],
			},
			{
				remote: "two",
				artist: "IC3PEAK",
				artistKey: "other",
				artists: [{ id: "other", name: "Guest" }],
				albumArtists: [{ id: "ice", name: "IC3PEAK" }],
			},
		],
	});
	assert.equal(db.library[0].artist, "Boulevard Depo, IC3PEAK");
	assert.equal(db.library[0].albumArtist, "Boulevard Depo");
	assert.deepEqual(db.artistTracks("ice"), [0, 1]);
	assert.equal(
		browseIndex(db, "artists", db.artists).rows.find((a) => a.id === "d").count,
		1,
	);
});
