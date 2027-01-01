import { test } from "node:test";
import assert from "node:assert/strict";
import { catalog, makeMix, homeMixes, mixCard, withWeeklyChart } from "./library.js";
const tracks = [
	{
		remote: "one",
		name: "One",
		artistKey: "P",
		albumKey: "A",
		number: 2,
		genre: "Rock",
		plays: 9,
		played: "2025-03-10",
		cover: "c1",
	},
	{
		remote: "two",
		name: "Two",
		artistKey: "P",
		albumKey: "A",
		number: 1,
		genre: "Rock",
		plays: 1,
		played: "2026-03-10",
		cover: "c1",
	},
	{
		remote: "three",
		name: "Three",
		artistKey: "P",
		albumKey: "B",
		genre: "Pop",
		cover: "c2",
	},
	{
		remote: "four",
		name: "Four",
		artistKey: "Q",
		albumKey: "C",
		genre: "Soul",
		cover: "c3",
		added: "2026-12-01",
	},
];
test("Link tracks, albums and artists independently of response order", () => {
	const d = catalog({ tracks, favIds: ["three", "one", "unknown"] });
	assert.deepEqual(d.favs, [2, 0]);
	assert.deepEqual(d.top, [0, 1]);
	assert.deepEqual(d.recent, [1, 0]);
	assert.equal(d.albums.length, 3);
	assert.equal(d.artists.length, 2);
	assert.equal(d.newest[0], 3);
	assert.deepEqual(d.group(0), [1, 0]);
	assert.deepEqual(d.group(0, true), [0, 1, 2]);
	assert.deepEqual(d.toIds(["two", "four", "two"]), [1, 3, 1]);
});
test("Discover excludes favorites and previously played tracks", () => {
	const d = catalog({ tracks, favIds: ["three"] });
	const m = makeMix(d, 1, d.favs, d.recent);
	assert.deepEqual(m.ids, [3]);
	assert.deepEqual(m.slots, [0]);
	assert.equal(makeMix(d, 1, d.favs, [3]), null);
});
test("Handle a small library without history or cover art", () => {
	const d = catalog({ tracks: [{ remote: "a/b", liked: "2024-01-05" }] });
	assert.deepEqual(d.favs, [0]);
	assert.deepEqual(makeMix(d, 0, [], []).ids, [0]);
	assert.equal(makeMix(d, 2, [], []), null);
	assert.equal(d.library[0].url, "sawnic://stream/?id=a%2Fb");
});

test("Large mixes keep the highest scoring track per artist before filling remaining slots", (t) => {
	for (const n of [1, 10, 35, 40, 100]) {
		const rows = Array.from({ length: 420 }, (_, i) => ({
			remote: String(i),
			artistKey: String(i % n),
			albumKey: String(i),
		}));
		const db = catalog({ tracks: rows });
		const scores = rows.map((_, i) => ((i * 43) % 79) / 80);
		let index = 0;
		const mock = t.mock.method(Math, "random", () => scores[index++]);
		const result = makeMix(db, 0, [], []);
		mock.mock.restore();
		const ranked = db.ids.slice().sort((a, b) => scores[b] - scores[a]);
		const artists = new Set();
		const first = ranked.filter((i) => {
			if (artists.has(i % n)) return false;
			artists.add(i % n);
			return true;
		});
		assert.deepEqual(
			result.ids,
			[...new Set([...first, ...ranked])].slice(0, 35),
		);
	}
});

test("Discover appears and disappears across syncs without duplicating Your Mix", () => {
	const heard = tracks.slice(0, 2);
	const old = catalog({ tracks: heard });
	const before = homeMixes(old);
	assert.deepEqual(
		before.map((m) => m.kind),
		[0, 2, 3],
	);
	const next = catalog({ tracks }, old);
	const available = homeMixes(next, before);
	assert.deepEqual(
		available.map((m) => m.kind),
		[1, 0, 2, 3],
	);
	assert.equal(available[1], before[0]);
	const after = homeMixes(catalog({ tracks: heard }, next), available);
	assert.deepEqual(
		after.map((m) => m.kind),
		[0, 2, 3],
	);
	const played = catalog(
		{ tracks: tracks.map((t) => ({ ...t, plays: 1 })) },
		next,
	);
	assert.deepEqual(
		homeMixes(played, available).map((m) => m.kind),
		[0, 2, 3],
	);
});

test("Weekly chart is third, keeps server order, and requires playable entries", () => {
	const db = catalog({ tracks });
	const mixes = homeMixes(db);
	const weekly = { ids: [1, 0, 2], counts: new Map([[1, 22], [0, 18], [2, 11]]) };
	const cards = withWeeklyChart(db, mixes, weekly);
	assert.deepEqual(cards.map((m) => m.kind), [1, 0, 4, 2, 3]);
	assert.equal(cards[2].nameKey, "weeklyTop");
	assert.equal(cards[2].ids, weekly.ids);
	assert.equal(cards[2].counts, weekly.counts);
	assert.equal(cards[3], mixes[2]);
	assert.equal(withWeeklyChart(db, mixes, null), mixes);
	assert.equal(withWeeklyChart(db, mixes, { ids: [] }), mixes);
});

test("Banner covers always point to playable slots from distinct albums", () => {
	const db = catalog({ tracks });
	const mix = makeMix(db, 0, [], []);
	const covers = mix.slots.map((slot) => db.library[mix.ids[slot]].art);
	assert.equal(covers.length, 3);
	assert.equal(new Set(covers).size, 3);
});

test("Each Home mix keeps its own palette across refreshes and server results", () => {
	const db = catalog({ tracks });
	const made = homeMixes(db);
	const colors = made.map((m) => m.palette);
	assert.equal(new Set(colors.map((c) => c["--tone"])).size, 4);
	assert.equal(new Set(colors.map((c) => c["--accent"])).size, 4);
	assert.equal(made.find((m) => m.kind === 0).palette["--tone"], "#b94e18");
	for (const m of made) {
		for (const value of Object.values(m.palette))
			assert.match(value, /^#[a-f0-9]{6}$/i);
		const rebuilt = mixCard(
			db,
			m.kind,
			m.ids.slice().reverse(),
			"discoverStream",
		);
		assert.deepEqual(rebuilt.palette, m.palette);
	}
});
