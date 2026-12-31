import { test } from "node:test";
import assert from "node:assert/strict";
import {
	automaticDownloads,
	batchStatus,
	clearedSettings,
	nextTransfer,
	offlineLibrary,
	removableTracks,
	renamedPlaylist,
	withoutPlaylist,
} from "./useDownloads.js";

const library = ["a", "b", "c"].map((remote) => ({ remote }));

test("renaming a downloaded playlist preserves order, duplicates and other downloads", () => {
	const playlist = { key: "p", title: "Drive", items: ["b", "a", "b"] };
	const other = { key: "q", title: "Drive", items: ["a"] };
	const album = { key: "p", kind: "album", items: ["a"] };
	const settings = { lists: [playlist, other, album], individual: ["c"] };
	const updated = renamedPlaylist(settings, "p", "Night Drive");
	assert.deepEqual(updated, {
		...settings,
		lists: [{ ...playlist, title: "Night Drive" }, other, album],
	});
	assert.equal(playlist.title, "Drive");
	assert.equal(renamedPlaylist(updated, "missing", "Test"), updated);
	assert.equal(renamedPlaylist(settings, "p", "Drive"), settings);
});

test("deleting a playlist only removes its own offline snapshot", () => {
	const playlist = { key: "p", title: "Drive", items: ["a", "b", "a"] };
	const other = { key: "q", title: "Drive", items: ["a"] };
	const album = { key: "p", kind: "album", items: ["a", "b"] };
	const settings = {
		lists: [playlist, other, album],
		individual: ["b"],
		likes: ["a"],
		auto: true,
	};
	const next = withoutPlaylist(settings, playlist.key);
	assert.deepEqual(next, { ...settings, lists: [other, album] });
	assert.equal(withoutPlaylist(next, playlist.key), next);
	assert.equal(settings.lists.length, 3);
});

test("download progress counts unique files and ignores unrelated transfers", () => {
	const list = { title: "Drive", ids: [0, 1, 0] };
	const previous = { title: "Drive", items: ["a", "b", "a"] };
	const status = (saved, jobs, transfer) =>
		batchStatus(
			list,
			library,
			new Set(saved),
			new Set(jobs),
			previous,
			transfer,
		);
	const pending = status(["b"], ["a"]);
	assert.deepEqual(pending.unique, ["a", "b"]);
	assert.equal(pending.count, 1);
	assert.equal(pending.working, true);
	assert.equal(pending.done, false);
	assert.equal(pending.progress, 0.5);
	const halfway = (id) => status(["b"], ["a", "c"], { id, fraction: 0.5 });
	assert.equal(halfway("a").progress, 0.75);
	assert.equal(halfway("c").progress, 0.5);
	assert.equal(halfway("b").progress, 0.5);
	const complete = status(["a", "b"], ["c"]);
	assert.equal(complete.working, false);
	assert.equal(complete.done, true);
	assert.deepEqual(complete.items, previous.items);
});

test("a ranking change keeps a collection saved, but playlist order and membership matter", () => {
	const previous = { title: "Set", items: ["a", "b"] };
	const status = (ids, kind) =>
		batchStatus(
			{ ids, kind, title: "Set" },
			library,
			new Set(["a", "b", "c"]),
			new Set(),
			previous,
		);
	assert.equal(status([1, 0], "artist").done, true);
	assert.equal(status([0, 2], "mix").done, false);
	assert.equal(status([1, 0]).done, false);
	assert.equal(status([0, 1, 0]).done, false);
});

test("removing a collection keeps shared and individually saved files", () => {
	const settings = {
		likes: ["b", "c"],
		individual: ["a"],
		lists: [{ kind: "album", items: ["c"] }, { items: ["d"] }],
	};
	assert.deepEqual(
		removableTracks(settings, ["a", "b", "c", "d", "e"], "artist"),
		["e"],
	);
	assert.deepEqual(removableTracks(settings, ["b", "c"], "fav"), ["b"]);
});

test("automatic favorites cannot remove files held by another download", () => {
	const favorites = { kind: "fav", items: ["a", "b"] };
	const settings = {
		individual: ["a"],
		lists: [favorites, { kind: "album", items: ["b"] }],
	};
	const eligible = () =>
		removableTracks(settings, favorites.items, "fav", favorites);
	assert.deepEqual(eligible(), []);
	settings.lists.pop();
	assert.deepEqual(eligible(), ["b"]);
	assert.deepEqual(removableTracks({}, ["a"], "fav"), ["a"]);
});

test("offline playlists exclude collection records and older Android album downloads", (t) => {
	const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
	t.after(() => {
		if (original) Object.defineProperty(globalThis, "localStorage", original);
		else delete globalThis.localStorage;
	});
	const lists = [
		{ key: "sawnic-album:old", title: "Old album", items: ["a"] },
		{ key: "sawnic-artist:m", kind: "artist", items: ["b"] },
		{ key: "nav", title: "Drive", items: ["b", "missing", "a", "b"] },
	];
	Object.defineProperty(globalThis, "localStorage", {
		configurable: true,
		value: { getItem: () => JSON.stringify({ lists }) },
	});
	const data = offlineLibrary(
		{ server: "https://music.example", user: "one" },
		{ offline: true, tracks: library },
	);
	assert.deepEqual(data.playlists, [
		{
			key: "nav",
			title: "Drive",
			items: ["b", "a", "b"],
			count: 3,
			readonly: true,
		},
	]);
});

test("Wi-Fi restrictions stop manual and automatic transfers while allowing local removal", () => {
	const waiting = new Map([
		["one", "manual"],
		["two", "auto"],
		["three", "remove"],
	]);
	assert.deepEqual(nextTransfer(waiting, true), ["three", "remove"]);
	waiting.delete("three");
	assert.equal(nextTransfer(waiting, true), undefined);
	assert.deepEqual(nextTransfer(waiting, false), ["one", "manual"]);
	waiting.delete("one");
	assert.equal(nextTransfer(waiting, true), undefined);
	assert.deepEqual(nextTransfer(waiting, false), ["two", "auto"]);
});

test("rebuilding automatic downloads skips saved and deliberately removed favorites", () => {
	const saved = new Set(["a", "other"]);
	const likes = ["a", "b", "c", "d"];
	assert.deepEqual(automaticDownloads(likes, ["c"], saved), ["b", "d"]);
	saved.add("b");
	assert.deepEqual(automaticDownloads(likes, ["c"], saved), ["d"]);
	assert.deepEqual(automaticDownloads(likes, [], saved), ["c", "d"]);
});

test("Wiping local music preserves auto favorites without re-adding existing likes", () => {
	const next = clearedSettings({
		auto: true,
		likes: ["a", "b"],
		ignored: ["a"],
		individual: ["c"],
		lists: [{ key: "one", items: ["b", "c"] }],
	});
	assert.equal(next.auto, true);
	assert.deepEqual(next.individual, []);
	assert.deepEqual(next.lists, []);
	assert.deepEqual(next.likes, ["a", "b"]);
	assert.deepEqual(
		automaticDownloads(["c", "a", "b"], next.ignored, new Set()),
		["c"],
	);
});
