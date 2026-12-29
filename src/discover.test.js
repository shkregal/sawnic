import { test } from "node:test";
import assert from "node:assert/strict";
import { catalog, homeMixes, mixCard } from "./library.js";
import { makeQueue, saveOrder, restoreOrder } from "./queue.js";
import {
	appendDiscover,
	chooseDiscover,
	discoverBatch,
	discoverSeeds,
	withDiscover,
} from "./discover.js";

const tracks = Array.from({ length: 90 }, (_, i) => ({
	remote: "song-" + i,
	artistKey: "artist-" + (i % 8),
	cover: "album-" + (i % 7),
	plays: i < 12 ? 1 : 0,
	played: i < 12 ? "2026-01-01" : "",
}));
const db = catalog({
	tracks,
	favIds: ["song-1", "song-2", "song-3", "song-4", "song-5"],
});
const random = () => 0;
const candidates = [db.ids.slice(12, 65), [0, 1, 2, 3, 4, 5]];
test("Discover plays six unheard matches then one favorite across refills", () => {
	const first = chooseDiscover(db, candidates, { random, count: 11 });
	const more = chooseDiscover(db, candidates, {
		random,
		offset: first.length,
		count: 10,
		exclude: first,
	});
	const all = first.concat(more);
	assert.equal(new Set(all).size, 21);
	all.forEach((id, i) =>
		assert((i + 1) % 7 === 0 ? db.favs.includes(id) : id >= 12),
	);
	assert(
		all.every(
			(id, i) =>
				!i || db.library[id].artistKey !== db.library[all[i - 1]].artistKey,
		),
	);
});
test("Discover filters unknowns, duplicates, skips, recent history and queued items", async () => {
	const seeds = [];
	const ids = await discoverBatch(
		db,
		async (remote) => {
			seeds.push(remote);
			return [
				"song-12",
				"song-12",
				"outside",
				"song-13",
				"song-14",
				"song-15",
				"song-16",
			];
		},
		{ random, skipped: [12], exclude: [13], history: [14], count: 2 },
	);
	assert.deepEqual(ids, [15, 16]);
	assert.equal(seeds.length, 3);
	assert(seeds.every((id) => id.startsWith("song-")));
	assert.equal(new Set(seeds).size, 3);
	assert.equal(discoverSeeds(db, { anchor: 28, random })[0], 28);
	assert(
		!discoverSeeds(db, { anchor: 28, skipped: [28], random }).includes(28),
	);
});
test("Discover can start from an empty listening history and tolerate a missing provider", async () => {
	const cold = catalog({ tracks: tracks.slice(20) });
	assert.deepEqual(discoverSeeds(cold, { random }), [0]);
	assert.deepEqual(
		await discoverBatch(cold, async () => ["song-20", "song-21", "song-22"], {
			random,
		}),
		[1, 2],
	);
	assert.deepEqual(
		await discoverBatch(db, async () => {
			throw Error("offline");
		}),
		[],
	);
	let requests = 0;
	assert.deepEqual(
		await discoverBatch({ ...db, offline: true }, async () => {
			requests++;
		}),
		[],
	);
	assert.equal(requests, 0);
	assert.deepEqual(chooseDiscover(db, [[]]), []);
});
test("Discover selects favorites from the profile if none are in the server results", () => {
	const ids = chooseDiscover(db, [db.ids.slice(12, 70)], { random, count: 7 });
	assert(db.favs.includes(ids[6]));
	assert.deepEqual(
		chooseDiscover(db, [[12, 13, 14, 15, 16, 17, 18]], {
			random,
			fav: [],
			count: 7,
		}),
		[12, 13, 14, 15, 16, 17, 18],
	);
});
test("Server Discover remains first with no unplayed tracks and leaves other mixes alone", () => {
	const heard = catalog({ tracks: tracks.slice(0, 10) });
	const old = homeMixes(heard);
	const mix = mixCard(heard, 1, [3, 4, 5], "discoverStream");
	const shown = withDiscover(old, mix);
	assert.equal(shown[0], mix);
	assert.equal(shown[1], old[0]);
	assert.equal(withDiscover(shown, mix).length, shown.length);
	assert.equal(withDiscover(old, null), old);
});
test("A long Discover queue retains previous controls, cadence, and manual additions on restore", () => {
	let q = { ...makeQueue([1, 2]), discover: true };
	for (let i = 0; i < 30; i++) {
		q.index = q.entries.length - 1;
		q = appendDiscover(q, [3, 4, 5, 6, 7, 8, 2]);
	}
	assert(q.entries.length < 115);
	assert.equal(q.entries.length + q.discoverTrim, 212);
	const order = saveOrder(q, db.library, 0);
	const restored = restoreOrder(order, null, db).queue;
	assert(restored.discover);
	assert.equal(restored.discoverTrim, q.discoverTrim);
	assert.equal(restored.entries[restored.index].id, 2);
});

test("My Wave keeps six new songs per favorite even before a server responds", () => {
	const mix = homeMixes(db).find((m) => m.kind === 1);
	assert.equal(mix.ids.length, 14);
	for (const [index, id] of mix.ids.entries()) {
		assert.equal(db.favs.includes(id), (index + 1) % 7 === 0);
	}
	assert.equal(homeMixes(db, [mix])[0], mix);
});
