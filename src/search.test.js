import { test } from "node:test";
import assert from "node:assert/strict";
import { catalog } from "./library.js";
import { browseIndex, browseResults } from "./browse.js";
import { albumIndex, albumResults } from "./albums.js";
import { rememberQuery, searchLibrary, searchTracks } from "./search.js";

const db = catalog({
	tracks: [
		{ remote: "1", name: "Чёрная река", artist: "Синий лес", album: "Белый день" },
		{ remote: "2", name: "Река", artist: "Поле", album: "Лето", artists: [{ name: "Поле", id: "p" }, { name: "Ветер", id: "v" }] },
		{ remote: "3", name: "First Light", artist: "Mira Vale", album: "Sunrise" },
	],
});

test("global search combines title, credits and album in any order", () => {
	const find = (q) => searchTracks(db.library, db.ids, q);
	assert.deepEqual(find("  СиНий\tрека  лес   черН "), [0]);
	assert.deepEqual(find("река  день лес"), [0]);
	assert.deepEqual(find("ветер река"), [1]);
	assert.deepEqual(find("Light  MIRA first\u00a0Vale"), [2]);
	assert.deepEqual(find("река first"), []);
	assert.deepEqual(find("   "), db.ids);
});

test("search respects active collection, ordering and duplicates", () => {
	for (const section of ["fav", "list", "songs"]) {
		const index = browseIndex(db, section, [1, 0, 1]);
		assert.deepEqual(browseResults(index, { search: "поле  река" }), [1, 1]);
	}
	assert.deepEqual(searchTracks(db.library, [1, 0], "река", 1), [1]);
	assert.deepEqual(albumResults(db, albumIndex(db), { search: "лес  день", order: "new" }), [0]);
});

test("recent queries ignore whitespace, deduplicate and keep the latest five", () => {
	let items = ["one", "two", "three", "four", "five"];
	items = rememberQuery(items, "    ");
	items = rememberQuery(items, "Light    Mira");
	assert.deepEqual(rememberQuery(items, "  light Mira "), ["light Mira", "one", "two", "three", "four"]);
});


test("best match distinguishes a credit, album, playlist and song", () => {
	const playlists = [{ title: "Hidden", hidden: true }, { title: "Road Trip" }];
	const find = (q) => searchLibrary(db, playlists, q);
	assert.equal(find("   "), null);
	assert.equal(find("Hidden").best, null);
	assert.equal(find(" СИНИЙ  лес ").best.kind, "artists");
	assert.equal(find("Ветер").best.kind, "artists");
	assert.equal(find("река").best.id, 1);
	assert.deepEqual(find("река").songs, [1, 0]);
	assert.equal(find("белый день").best.kind, "albums");
	assert.equal(find("trip road").best.kind, "playlists");
	assert.deepEqual(find("trip").playlists, [1]);
	assert.deepEqual(find("vale   light  Mira").songs, [2]);
	assert.deepEqual(find("mira").albums, [2]);
	assert.equal(find("Light first").best.kind, "songs");
});
