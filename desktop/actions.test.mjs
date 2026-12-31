import { test } from "node:test";
import assert from "node:assert/strict";
import { copyTrackLink, playlistChange, reportPlay } from "./actions.mjs";
const account = { server: "https://music.example.org", user: "test" };

test("share a single track for a week without copying login parameters", async () => {
	const written = [];
	const clipboard = { writeText: (x) => written.push(x) };
	let url = "https://share.example.org/share/abc";
	const client = {
		account,
		call: async (name, args) => {
			assert.equal(name, "createShare");
			assert.deepEqual(args, {
				id: "track",
				expires: 604800010,
				downloadable: false,
			});
			return { shares: { share: [{ id: "abc", url }] } };
		},
	};
	await copyTrackLink(client, "track", clipboard, 10);
	assert.deepEqual(written, [url]);
	for (url of [
		"https://share.example.org/share/abc?t=bad",
		"javascript:alert(1)",
		"https://user@example.org/share/abc",
		"http://example.org/share/abc",
		"https://example.org/rest/stream",
	]) {
		await assert.rejects(copyTrackLink(client, "track", clipboard, 10));
	}
	assert.equal(written.length, 1);
});

test("playlist writes are incremental and a stale removal cannot delete another song", async () => {
	const calls = [];
	const client = {
		account,
		call: async (name, args) => {
			calls.push([name, args]);
			if (name === "createPlaylist")
				return { playlist: { id: "p", name: args.name, songCount: 1 } };
			if (name === "getPlaylist")
				return {
					playlist: {
						owner: "test",
						entry: [{ id: "a" }, { id: "b" }, { id: "a" }],
					},
				};
			return {};
		},
	};
	const change = (data) => playlistChange(client, { key: "p", ...data });
	assert.equal(
		(await change({ action: "create", name: " Road ", track: "a" })).key,
		"p",
	);
	assert.deepEqual(calls.pop(), [
		"createPlaylist",
		{ name: "Road", songId: "a" },
	]);
	assert.equal((await change({ action: "add", track: "b" })).duplicate, true);
	assert.equal(calls.pop()[0], "getPlaylist");
	await assert.rejects(
		change({ action: "remove", track: "a", position: 1 }),
		/changed/,
	);
	assert.equal(calls.pop()[0], "getPlaylist");
	await change({ action: "remove", track: "a", position: 2 });
	assert.deepEqual(calls.pop(), [
		"updatePlaylist",
		{ playlistId: "p", songIndexToRemove: 2 },
	]);
	await change({ action: "add", track: "c" });
	assert.deepEqual(calls.pop(), [
		"updatePlaylist",
		{ playlistId: "p", songIdToAdd: "c" },
	]);
	await change({ action: "rename", name: "Night" });
	assert.deepEqual(calls.pop(), [
		"updatePlaylist",
		{ playlistId: "p", name: "Night" },
	]);
});

test("deletion requires the confirmed playlist to still exist, match and be writable", async () => {
	const calls = [];
	const change = { action: "delete", key: "p", name: "Night" };
	const original = { id: "p", name: "Night", owner: account.user };
	let current;
	const client = {
		account,
		call: async (method, args) => {
			if (method === "getPlaylists")
				return { playlists: { playlist: [current] } };
			calls.push([method, args]);
		},
	};
	for (const edit of [
		{ id: "other" },
		{ name: "Renamed" },
		{ owner: "another" },
		{ readOnly: true },
	]) {
		current = { ...original, ...edit };
		await assert.rejects(playlistChange(client, change), /changed/);
	}
	current = original;
	await assert.rejects(
		playlistChange(client, { ...change, name: undefined }),
		/changed/,
	);
	assert.deepEqual(calls, []);
	await playlistChange(client, change);
	assert.deepEqual(calls, [["deletePlaylist", { id: "p" }]]);
});

test("now playing and counted plays use distinct scrobble submissions", async () => {
	const calls = [];
	const client = { call: async (...a) => calls.push(a) };
	for (const submission of [false, true])
		await reportPlay(client, "a", submission);
	assert.deepEqual(calls, [
		["scrobble", { id: "a", submission: false }],
		["scrobble", { id: "a", submission: true }],
	]);
	await assert.rejects(reportPlay(client, "a", "false"));
});

test("playlist creation keeps selection order and supports empty lists", async () => {
	const calls = [];
	const client = {
		account,
		call: async (method, args) => {
			calls.push([method, args]);
			return { playlist: { id: "p", name: args.name } };
		},
	};
	const create = (track) => playlistChange(client, { action: "create", name: "Mix", track });
	await create();
	await create(["b", "a"]);
	await assert.rejects(create(Array(51).fill("a")));
	assert.deepEqual(calls, [
		["createPlaylist", { name: "Mix" }],
		["createPlaylist", { name: "Mix", songId: ["b", "a"] }],
	]);
});

test("adding a song checks current write access even if the cached playlist was writable", async () => {
	for (const playlist of [{ owner: "other" }, { readOnly: true }, { readonly: true }]) {
		const calls = [];
		const client = {
			account,
			call: async (method) => {
				calls.push(method);
				return { playlist };
			},
		};
		await assert.rejects(playlistChange(client, { action: "add", key: "p", track: "a" }));
		assert.deepEqual(calls, ["getPlaylist"]);
	}
});
