import { test } from "node:test";
import assert from "node:assert/strict";
import {
	automaticTracks, favoritesKey, refreshSubscriptions, setAutomatic, updatedPlaylist,
} from "./offlineSync.js";
import {
	automaticDownloads, clearedSettings, removableTracks, withoutPlaylist,
} from "./useDownloads.js";

const favorites = { kind: "fav", key: favoritesKey, items: ["b", "a"] };
const playlist = { key: "p", title: "Drive", items: ["b", "c", "b"] };
const subscribed = () => setAutomatic(
	setAutomatic({ likes: favorites.items }, favorites, true),
	playlist, true,
);
const pending = (settings, saved = []) =>
	automaticDownloads([...automaticTracks(settings)], settings.ignored, new Set(saved));

test("the Favorites button and settings share one flag and one deduplicated queue", () => {
	const both = subscribed();
	assert.equal(both.auto, true);
	assert.deepEqual(pending(both), ["b", "a", "c"]);
	assert.deepEqual(pending({ ...both, likes: ["d", ...both.likes] }, ["a", "c"]), ["d", "b"]);
	const paused = setAutomatic(both, favorites, false);
	assert.equal(paused.auto, false);
	assert.deepEqual(pending(paused), ["b", "c"]);
	assert.deepEqual(pending(setAutomatic(both, playlist, false)), ["b", "a"]);
	assert.deepEqual(pending(withoutPlaylist(both, "p")), ["b", "a"]);
});

test("playlist updates preserve remote order, duplicates and offline manual exceptions", () => {
	const settings = { ...subscribed(), ignored: ["c", "d"] };
	const entries = ["d", "c", "d", "e"];
	const next = updatedPlaylist(settings, "p", "Road", entries);
	assert.deepEqual(next.lists[0].items, entries);
	assert.equal(next.lists[0].title, "Road");
	assert.deepEqual(pending(next, ["a", "b"]), ["e"]);
	assert.equal(updatedPlaylist(next, "p", "Road", entries.slice()), next);
	const retry = setAutomatic(next, next.lists[0], true);
	assert.deepEqual(pending(retry, ["a", "b"]), ["d", "c", "e"]);
	const other = { ...withoutPlaylist(next, "p"), individual: ["c"], lists: [{ kind: "album", items: ["d"] }] };
	assert.deepEqual(removableTracks(other, ["b", "c", "d", "e"]), ["e"]);
});

test("paused, legacy and static downloads do not follow changes", () => {
	const old = { lists: [playlist, favorites, { ...playlist, kind: "album", key: "record" }] };
	assert.deepEqual(pending(old), []);
	assert.equal(updatedPlaylist(old, "p", "New", ["d"]), old);
	const paused = setAutomatic(subscribed(), playlist, false);
	assert.equal(updatedPlaylist(paused, "p", "New", ["d"]), paused);
	assert.deepEqual(paused.lists[0].items, playlist.items);
	const empty = setAutomatic({}, { ...playlist, items: [] }, true);
	assert.deepEqual(pending(updatedPlaylist(empty, "p", "Drive", ["first"])), ["first"]);
});

test("clearing storage downloads only future additions in followed lists", () => {
	const cleared = clearedSettings(subscribed());
	assert.deepEqual(pending(cleared), []);
	const next = updatedPlaylist(cleared, "p", "Drive", ["c", "d"]);
	assert.deepEqual(pending({ ...next, likes: ["e", "b"] }), ["e", "d"]);
});

test("check subscribed lists only, including same-length replacements and reorders", async () => {
	const state = { settings: subscribed(), checked: new Map() };
	const calls = [];
	const refresh = (changed, items) => refreshSubscriptions(
		state, [{ ...playlist, changed, count: 3 }, { key: "other" }],
		async (key) => { calls.push(key); return items; },
		(meta, ids) => { state.settings = updatedPlaylist(state.settings, meta.key, meta.title, ids); },
		() => true,
	);
	await refresh("1", playlist.items);
	await refresh("1", playlist.items);
	await refresh("2", ["b", "d", "b"]);
	assert.deepEqual(calls, ["p", "p"]);
	assert.deepEqual(pending(state.settings, ["a", "b", "c"]), ["d"]);
	await refresh("3", ["d", "b", "b"]);
	assert.deepEqual(state.settings.lists[0].items, ["d", "b", "b"]);
});

test("failed, partial or late reads cannot overwrite local changes or a new session", async () => {
	const state = { settings: subscribed(), checked: new Map() };
	let applied = 0;
	const read = (fetch, current = () => true) =>
		refreshSubscriptions(state, [playlist], fetch, () => applied++, current);
	await read(async () => { throw Error("offline"); });
	await read(async () => [null]);
	let active = true;
	await read(async () => { active = false; return []; }, () => active);
	await read(async () => {
		state.settings = updatedPlaylist(state.settings, "p", "Drive", ["x"]);
		return ["obsolete"];
	});
	assert.equal(applied, 0);
	assert.equal(state.checked.size, 0);
	await read(async () => ["x"]);
	assert.equal(applied, 1);
});
