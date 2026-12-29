import { test } from "node:test";
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { access, mkdtemp, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { Downloads } from "./offline.mjs";
test("Downloads survive a restart and honor ranges, isolation and removal", async (t) => {
	const root = await mkdtemp(path.join(tmpdir(), "sawnic-files-"));
	t.after(() => rm(root, { recursive: true, force: true }));
	const track = { remote: "../track", name: "Sample" };
	const client = {
		account: { user: "u", server: "https://example.test" },
		load: async () => ({ tracks: [track] }),
		media: async () =>
			new Response("0123456789", { headers: { "Content-Type": "audio/mpeg" } }),
	};
	let store = new Downloads(root, client);
	await store.open();
	await store.library();
	await store.change(track.remote, true);
	client.load = client.media = async () => {
		throw Error("offline");
	};
	store = new Downloads(root, client);
	await store.open();
	assert.deepEqual((await store.library()).tracks, [track]);
	const range = (value) =>
		store.media(
			new Request("sawnic://stream/?id=..%2Ftrack", {
				headers: { range: value },
			}),
		);
	assert.equal(await (await range("bytes=3-5")).text(), "345");
	assert.equal(await (await range("bytes=-2")).text(), "89");
	assert.equal((await range("bytes=100-")).status, 416);
	const other = new Downloads(root, {
		...client,
		account: { ...client.account, user: "another" },
	});
	await other.open();
	assert.equal(other.available.size, 0);
	await store.change(track.remote, false);
	await assert.rejects(store.library(), /offline/);
});

test(
	"A partial download reports its fraction before the track becomes available",
	{ timeout: 5000 },
	async (t) => {
		const root = await mkdtemp(path.join(tmpdir(), "sawnic-progress-"));
		t.after(() => rm(root, { recursive: true, force: true }));
		let stream;
		const body = new ReadableStream({
			start(controller) {
				stream = controller;
				stream.enqueue(Buffer.from("12345"));
			},
		});
		const store = new Downloads(root, {
			account: { user: "demo", server: "https://example.test" },
			load: async () => ({ tracks: [{ remote: "song" }] }),
			media: async () =>
				new Response(body, { headers: { "Content-Length": "10" } }),
		});
		await store.open();
		await store.library();
		const updates = [];
		await store.change("song", true, (fraction) => {
			updates.push({ fraction, available: store.available.has("song") });
			stream.enqueue(Buffer.from("67890"));
			stream.close();
		});
		assert.deepEqual(updates, [{ fraction: 0.5, available: false }]);
		assert.equal(store.available.get("song").size, 10);
	},
);

test("Clearing an in-flight catalog write preserves offline audio and the download index", async (t) => {
	const root = await mkdtemp(path.join(tmpdir(), "sawnic-clear-"));
	t.after(() => rm(root, { recursive: true, force: true }));
	const client = {
		account: { user: "demo", server: "https://example.test" },
		load: async () => ({ tracks: [{ remote: "song", name: "Offline" }] }),
		catalogTime: Date.now(),
		media: async () => new Response("audio"),
	};
	const store = new Downloads(root, client, true);
	await store.open();
	await store.library();
	await store.change("song", true);
	await access(store.cacheFile);
	await Promise.all([store.remember(true), store.clearCache()]);
	await assert.rejects(access(store.cacheFile), { code: "ENOENT" });
	client.load = async () => {
		throw Error("offline");
	};
	const restored = new Downloads(root, client, true);
	await restored.open();
	assert.equal((await restored.library()).tracks[0].remote, "song");
	assert.equal(
		await (
			await restored.media(new Request("sawnic://stream/?id=song"))
		).text(),
		"audio",
	);
});

test(
	"Clear downloads cancels an active transfer without clearing cache or another account",
	{ timeout: 5000 },
	async (t) => {
		const root = await mkdtemp(path.join(tmpdir(), "sawnic-clear-"));
		t.after(() => rm(root, { recursive: true, force: true }));
		const client = {
			account: { server: "https://example.test", user: "demo" },
			load: async () => ({ tracks: [{ remote: "a" }, { remote: "b" }] }),
			media: async () => new Response("sample"),
		};
		const store = new Downloads(root, client);
		const other = new Downloads(root, {
			...client,
			account: { ...client.account, user: "other" },
		});
		for (const downloads of [store, other]) {
			await downloads.open();
			await downloads.library();
			await downloads.change("a", true);
			assert.equal(downloads.downloadBytes(), 6);
		}
		await writeFile(store.cacheFile, "keep");
		client.media = async (req) =>
			new Promise((resolve, reject) => {
				req.signal.addEventListener("abort", () => reject(Error("cancelled")));
			});
		const pending = assert.rejects(store.change("b", true), /cancelled/);
		await store.clearDownloads();
		await pending;
		assert.equal(store.jobs.size, 0);
		assert.equal(store.downloadBytes(), 0);
		assert.equal(other.downloadBytes(), 6);
		await access(store.cacheFile);
		const reopened = new Downloads(root, client);
		await reopened.open();
		assert.equal(reopened.available.size, 0);
	},
);
