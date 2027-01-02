import { test } from "node:test";
import assert from "node:assert/strict";
import { catalog, makeMix } from "./library.js";
import { affinity, rankByMood, retuneQueue, tuning } from "./mixTuning.js";
import { chooseDiscover, discoverBatch, discoverSeeds } from "./discover.js";
import { enqueueNext, makeQueue, restoreOrder, saveOrder } from "./queue.js";
import { extendQueue } from "./radio.js";

const random = () => 0;
const tracks = Array.from({length: 50}, (_, i) => ({
	remote: "song-" + i, artistKey: "artist-" + i, albumKey: "album-" + i,
	name: "Song " + i, plays: i < 10 ? 1 : 0,
}));
Object.assign(tracks[21], {moods: ["sad"], bpm: 73});
Object.assign(tracks[22], {genre: "Blues"});
Object.assign(tracks[23], {name: "Слёзы"});
const db = catalog({ tracks, favIds: tracks.slice(0, 7).map(t => t.remote) });
const sad = tuning({mood: "sad", pace: "slow"});

test("saved choices are sanitized and retain independent fields", () => {
	assert.deepEqual(tuning(null), {mood:"any", pace:"any", balance:"balanced"});
	assert.deepEqual(tuning({mood:"n/a", pace:"slow", balance:7}), {...tuning(), pace:"slow"});
});

test("tags and BPM take priority over genres, titles and untagged results", () => {
	assert.deepEqual(rankByMood(db,[20,23,22,21],sad), [21,22,23,20]);
	assert.ok(affinity({bpm:140},sad) < affinity({bpm:80},sad));
	assert.equal(affinity({bpm:72, moods:["sad"]},tuning()), 0);
	assert.equal(discoverSeeds(db, {settings:sad,random})[0],21);
	assert.equal(discoverSeeds(db, {settings:sad,skipped:[21],random})[0],22);
});

test("My Wave and Your Mix have distinct defaults, with selectable exploration", () => {
	const count = (kind,balance) => chooseDiscover(db,[db.ids],{
		kind, settings:tuning({balance}), count:7, random,
	}).filter(id => db.favs.includes(id)).length;
	assert.equal(count(1),1);
	assert.equal(count(0),3);
	assert.equal(count(1,"familiar"),5);
	assert.equal(count(0,"explore"),0);
	const familiar = chooseDiscover(db, [db.ids.slice(7)], {
		fav:[], settings:tuning({balance:"familiar"}), count:3, random,
	});
	assert.deepEqual(familiar,[7,8,10]);
});

test("a short server list can be supplemented without duplicates, skips or foreign IDs", async () => {
	const result = await discoverBatch(db, async () => ["song-44","outside","song-44"], {
		kind:0, sources:1, supplement:db.ids.slice(10), skipped:[10], exclude:[11],
		count:35, random,
	});
	assert.equal(new Set(result).size,35);
	assert.ok(result.includes(44));
	assert.ok(!result.includes(10) && !result.includes(11));
});

test("retuning preserves queue history, playback slot and Play Next across a restart", () => {
	const original = {...enqueueNext(makeQueue([1,2,3,4], 1),8),mixKind:0};
	assert.equal(retuneQueue(original,1,[6]),original);
	const changed = retuneQueue(original,0,[8,2,9,10]);
	assert.equal(changed.entries[1],original.entries[1]);
	assert.deepEqual(changed.entries.map(t => t.id),[1,2,8,9,10]);
	const restored = restoreOrder(saveOrder(changed,db.library,0),{remote:"song-2",elapsed:35},db);
	assert.equal(restored.queue.mixKind,0);
	assert.equal(restored.elapsed,35);
	assert.deepEqual(restored.queue.entries,changed.entries);
});

test("local supplements never add recently skipped songs back as favorites", () => {
	const skipped = [0,1,2,3,4,5,6,21];
	for(const kind of [0,1]){
		const mix = makeMix(db,kind,db.favs,[],sad,skipped);
		assert.ok(mix.ids.length && mix.ids.every(id => !skipped.includes(id)));
	}
});

test("autoplay favors the tail song's server matches and respects skips", () => {
	const q = makeQueue([10,11,12]);
	const result = extendQueue(q,db,{similar:[35,36,37],skipped:[35],random});
	assert.equal(result.entries[3].id,36);
	assert.ok(!result.entries.some(t => t.id===35));
	assert.ok(result.entries.slice(3).every(t => t.auto));
});

test("each mood recognizes its own tag and Energy respects an explicit tempo", () => {
	for (const mood of ["sad", "aggressive", "happy", "relaxed", "danceable", "energy"]) {
		const value = tuning({ mood });
		assert.equal(value.mood, mood);
		assert.ok(affinity({ moods: [mood] }, value) > 0);
	}
	const energy = tuning({ mood: "energy" });
	assert.ok(affinity({ genre: "Drum and Bass" }, energy) > 0);
	assert.ok(affinity({ bpm: 155 }, energy) > affinity({ bpm: 95 }, energy));
	assert.ok(affinity({ bpm: 155 }, { ...energy, pace: "slow" }) < 0);
});

test("one highly tagged artist cannot crowd out every other mood match", () => {
	const library = catalog({
		tracks: ["a", "a", "a", "b", "c"].map((artistKey, i) => ({
			remote: String(i), artistKey, moods: i < 3 ? ["sad"] : [], genre: "Blues",
		})),
		favIds: [],
	});
	const ids = chooseDiscover(library, [library.ids], { settings: tuning({ mood: "sad" }), random });
	assert.deepEqual(ids.slice(0, 3), [0, 3, 4]);
	assert.equal(new Set(ids).size, 5);
});

test("mood picks spread out a dominant artist and alternate versions without dropping short lists", () => {
	const tracks = Array.from({length: 32}, (_, i) => ({
		remote: String(i), artistKey: i < 16 ? "dominant" : "other" + i,
		name: i < 16 ? "Same Song (" + i + " Remix)" : "Song " + i,
		genre: i < 16 ? "Disco" : "Rock",
	}));
	const data = catalog({tracks, favIds: []});
	const settings = tuning({mood:"danceable"});
	const picks = chooseDiscover(data, [data.ids], {settings, random});
	assert.equal(picks.length, 14);
	assert.equal(picks.filter(i => i < 16).length, 1);
	assert.equal(chooseDiscover(data, [[0,1,2]], {settings, random}).length, 3);
});

test("dedicated My Wave can tune an all-heard library offline without reviving skips", () => {
	const old = catalog({ tracks: tracks.slice(0, 6), offline: true });
	const wave = makeMix(old, 1, [], [], sad, [0]);
	assert.equal(wave.kind, 1);
	assert.equal(wave.ids.length, 5);
	assert.ok(!wave.ids.includes(0));
});

test("a favorite slot can use another liked artist when the server repeats the last one", () => {
	const data = catalog({ tracks: ["a","b","a"].map((artistKey, i) => ({
		remote: String(i), artistKey, name: "Song " + i,
	})), favIds: ["0","1"] });
	const ids = chooseDiscover(data, [[2,0]], {settings:sad, offset:5, count:2, random});
	assert.deepEqual(ids,[2,1]);
});

test("interactive discovery can use ready server results while one seed is slow", async () => {
	let requests = 0;
	const found = await discoverBatch(db, async () => {
		if (++requests === 1) return ["song-37"];
		await new Promise(resolve => setTimeout(resolve, 55));
		return ["song-38"];
	}, { sources:2, waitMs:10, random });
	assert.deepEqual(found,[37]);
});
