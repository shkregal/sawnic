import { test } from "node:test";
import assert from "node:assert/strict";
import { browseIndex, browseResults } from "./browse.js";
import { catalog } from "./library.js";

const tracks = [
	{
		remote: "a",
		name: "Song 10",
		artist: "Eve",
		album: "Red",
		plays: 2,
		genre: "Jazz",
		added: "2025-01-03",
		seconds: 200,
	},
	{
		remote: "b",
		name: "Song 2",
		artist: "Eve",
		album: "Red",
		plays: 5,
		genres: ["Pop", "Folk"],
		added: "2025-01-15",
		seconds: 180,
	},
	{
		remote: "c",
		name: "Intro",
		artist: "Alex",
		album: "Blue",
		plays: 6,
		added: "2024-12-01",
		seconds: 90,
	},
	{ remote: "d", name: "Outro", artist: "Ted", album: "Green", plays: 0 },
];
const data = catalog({ tracks });
test("Track and favorite sort orders leave queue sources untouched and put unknown dates last", () => {
	const source = [0, 3, 1, 2],
		idx = browseIndex(data, "fav", source);
	assert.deepEqual(
		browseResults(idx, { order: "trackTitle", search: " song " }),
		[1, 0],
	);
	assert.deepEqual(
		browseResults(idx, { order: "addedDate", reverse: true }),
		[2, 0, 1, 3],
	);
	assert.deepEqual(
		browseResults(idx, { order: "favoriteOrder", reverse: true }),
		[2, 1, 3, 0],
	);
	assert.deepEqual(browseResults(idx, { order: "durationSort" }), [2, 1, 0, 3]);
	assert.deepEqual(source, [0, 3, 1, 2]);
});
test("Artist order uses combined play counts and track counts", () => {
	const idx = browseIndex(data, "artists", data.artists);
	for (const order of ["top", "trackTotal", "addedDate"])
		assert.equal(
			data.artistByKey.get(browseResults(idx, { order })[0]).artist,
			"Eve",
		);
	assert.equal(
		data.artistByKey.get(browseResults(idx, { order: "byArtist" })[0]).artist,
		"Alex",
	);
});
test("Recent albums combine search, time since latest addition and genres from all tracks", () => {
	const idx = browseIndex(data, "new", data.newest);
	const now = Date.parse("2025-01-17");
	const filter = { order: "addedDate", genre: "Jazz", days: 7, search: "EVE" };
	assert.deepEqual(browseResults(idx, filter, now), [1]);
	assert.deepEqual(browseResults(idx, { ...filter, days: 1 }, now), []);
	assert.deepEqual(browseResults(idx, { order: "top", days: 90 }, now), [1, 2]);
});
