import { test } from "node:test";
import assert from "node:assert/strict";
import { Navidrome, normalize } from "./navidrome.mjs";
const account = {
	server: "https://music.example.org/base/",
	user: "listener",
	password: "test-password",
};
test("Require HTTPS or a local server and keep credentials out of redirects", async () => {
	assert.throws(() => normalize({ ...account, server: "http://example.org" }));
	assert.throws(() =>
		normalize({ ...account, server: "https://me:password@example.org" }),
	);
	const client = new Navidrome(account, (url, opts) => {
		assert.equal(url, "https://music.example.org/base/rest/ping.view");
		assert.equal(opts.redirect, "error");
		assert.equal(opts.method, "POST");
		assert.equal(opts.body.get("u"), account.user);
		assert.ok(!opts.body.toString().includes(account.password));
		assert.ok(opts.body.get("s") && opts.body.get("t"));
		return Response.json({
			"subsonic-response": { status: "failed", error: { code: 40 } },
		});
	});
	await assert.rejects(client.call("ping"), /login/);
});
test("Load every page when the server reduces the requested page size", async () => {
	const client = new Navidrome(account);
	const pages = [];
	client.call = async (name, args) => {
		if (name === "search3") {
			pages.push(args.songOffset);
			return {
				searchResult3: {
					song: [{ id: "one" }, { id: "two" }].slice(
						args.songOffset,
						args.songOffset + 1,
					),
				},
			};
		}
		if (name === "getStarred2") return { starred2: { song: [{ id: "one" }] } };
		if (name === "getPlaylists") throw new Error("api");
		return {};
	};
	const d = await client.load();
	assert.deepEqual(pages, [0, 1, 2]);
	assert.deepEqual(
		d.tracks.map((t) => t.remote),
		["one", "two"],
	);
	assert.deepEqual(d.favIds, ["one"]);
	assert.deepEqual(d.playlists, []);
	assert.equal(JSON.stringify(d).includes(account.password), false);
});
test("Forward byte ranges for seeking and filter response headers", async () => {
	const client = new Navidrome(account, (url, options) => {
		assert.equal(new URL(url).searchParams.get("id"), "one");
		assert.equal(options.headers.Range, "bytes=2-4");
		return new Response("123", {
			status: 206,
			headers: {
				"Content-Type": "audio/flac",
				"Content-Range": "bytes 2-4/10",
				"Set-Cookie": "private=1",
			},
		});
	});
	const r = await client.media(
		new Request("sawnic://stream/?id=one", { headers: { Range: "bytes=2-4" } }),
	);
	assert.equal(r.status, 206);
	assert.equal(r.headers.get("Content-Range"), "bytes 2-4/10");
	assert.equal(r.headers.get("Set-Cookie"), null);
	assert.equal(r.headers.get("Access-Control-Allow-Origin"), "file://");
	assert.equal(await r.text(), "123");
});
test("Reject HTML responses in place of cover art", async () => {
	const client = new Navidrome(
		account,
		() => new Response("error", { headers: { "content-type": "text/html" } }),
	);
	assert.equal(
		(await client.media(new Request("sawnic://cover/?id=one"))).status,
		404,
	);
});
test("Request original audio by default and MP3 only for fallback playback", async () => {
	const calls = [];
	const client = new Navidrome(account, (url) => {
		const params = new URL(url).searchParams;
		calls.push([params.get("format"), params.get("maxBitRate")]);
		return new Response(null, { headers: { "Content-Type": "audio/mpeg" } });
	});
	for (const suffix of ["", "&format=mp3", "&format=unknown"]) {
		await client.media(new Request("sawnic://stream/?id=one" + suffix));
	}
	assert.deepEqual(calls, [
		[null, null],
		["mp3", "320"],
		[null, null],
	]);
});

test("failed playlist refresh preserves the last list until the server confirms a change", async () => {
	const client = new Navidrome(account);
	let response = {
		playlists: { playlist: [{ id: "p1", name: "Test", songCount: 1 }] },
	};
	client.call = async (name, args) => {
		if (name === "search3")
			return { searchResult3: { song: args.songOffset ? [] : [{ id: "s" }] } };
		if (name === "getPlaylists") {
			if (!response) throw new Error("offline");
			return response;
		}
		return {};
	};
	const first = await client.load();
	assert.equal(first.playlists[0].key, "p1");
	response = null;
	const partial = await client.load();
	assert.deepEqual(partial.playlists, first.playlists);
	assert.equal(partial.playlistsUnavailable, true);
	response = { playlists: {} };
	const empty = await client.load();
	assert.deepEqual(empty.playlists, []);
	assert.equal(empty.playlistsUnavailable, false);
});

test("Profile distinguishes a working server from network and sign-in failures", async () => {
	const client = new Navidrome(account);
	for (const [result, expected] of [
		[Response.json({ "subsonic-response": { status: "ok" } }), "online"],
		[
			Response.json({
				"subsonic-response": { status: "failed", error: { code: 40 } },
			}),
			"unauthorized",
		],
		[new Response("offline", { status: 503 }), "offline"],
		[new Response("not a Subsonic server"), "offline"],
	]) {
		client.request = async (url, options) => {
			assert.equal(url, "https://music.example.org/base/rest/ping.view");
			assert.ok(options.signal);
			return result;
		};
		assert.equal(await client.serverStatus(), expected);
	}
});

test("Discover queries sonic matches with a track ID and uses the order returned by Navidrome", async () => {
	const client = new Navidrome(account, async (url, { body }) => {
		assert(url.endsWith("/rest/getSonicSimilarTracks.view"));
		assert.equal(body.get("id"), "seed-track");
		assert.equal(body.get("count"), "60");
		return Response.json({
			"subsonic-response": {
				status: "ok",
				sonicMatch: [
					{ entry: { id: "b" }, similarity: 0.97 },
					{ entry: { id: "a" }, similarity: 0.89 },
				],
			},
		});
	});
	assert.deepEqual(await client.discover("seed-track"), ["b", "a"]);
});
test("a temporary sonic error falls back by song ID, then retries after cooldown", async () => {
	const routes = [];
	const client = new Navidrome(account, async (url, {body}) => {
		const sonic = url.endsWith("/getSonicSimilarTracks.view");
		routes.push([sonic,body.get("id")]);
		return Response.json({"subsonic-response": sonic
			? {status:"failed", error:{code:0,message:"Internal Server Error"}}
			: {status:"ok", similarSongs2:{song:[{id:"match"}]}}});
	});
	assert.deepEqual(await client.discover("seed-a"),["match"]);
	assert.deepEqual(await client.discover("seed-b"),["match"]);
	assert.ok(client.retrySonicAt > Date.now());
	client.retrySonicAt = Date.now() - 1;
	assert.deepEqual(await client.discover("seed-c"),["match"]);
	assert.deepEqual(routes,[
		[true,"seed-a"],[false,"seed-a"],[false,"seed-b"],[true,"seed-c"],[false,"seed-c"],
	]);
});

test("Legacy Instant Mix uses the same song ID and never retries a rejected login", async () => {
	const routes = [];
	const client = new Navidrome(account, async (url, { body }) => {
		routes.push(url.split("/").pop());
		assert.equal(body.get("id"), "seed-track");
		if (routes.length === 1) return new Response("missing", { status: 404 });
		return Response.json({
			"subsonic-response": {
				status: "ok",
				similarSongs2: { song: [{ id: "one" }] },
			},
		});
	});
	assert.deepEqual(await client.discover("seed-track"), ["one"]);
	assert.deepEqual(routes, [
		"getSonicSimilarTracks.view",
		"getSimilarSongs2.view",
	]);
	assert.deepEqual(await client.discover("seed-track"), ["one"]);
	assert.equal(routes.length, 3);
	assert.equal(routes.at(-1), "getSimilarSongs2.view");
	let calls = 0;
	const offline = new Navidrome(account, async () => {
		calls++;
		return Response.json({
			"subsonic-response": { status: "failed", error: { code: 40 } },
		});
	});
	assert.deepEqual(await offline.discover("seed-track"), []);
	assert.equal(calls, 1);
});

test("Artist image index reads cover IDs without exporting third-party image URLs", async () => {
	const client = new Navidrome(account);
	client.call = async (name) => {
		assert.equal(name, "getArtists");
		return {
			artists: {
				index: [
					{
						artist: [
							{
								id: "artist-1",
								coverArt: "ar-1",
								artistImageUrl: "https://cdn.invalid/a",
							},
							{ id: "artist-2", coverArt: "" },
							{ id: "artist-3" },
							{ coverArt: "ar-4" },
						],
					},
					{},
					{ artist: [{ id: "artist-5", coverArt: "ar-5" }] },
				],
			},
		};
	};
	assert.deepEqual(await client.artistImages(), [
		["artist-1", "ar-1"],
		["artist-5", "ar-5"],
	]);
	client.call = async () => ({});
	assert.deepEqual(await client.artistImages(), []);
});

test("Portrait cache separates resolutions and accounts and ignores invalid responses", async () => {
	const sizes = [];
	const request = async (url) => {
		const u = new URL(url);
		assert.equal(u.pathname, "/base/rest/getCoverArt.view");
		assert.equal(u.searchParams.get("id"), "ar-1&a");
		sizes.push(u.searchParams.get("size"));
		if (sizes.length === 1) return new Response("broken", { status: 404 });
		return new Response("portrait-" + sizes.length, {
			headers: { "Content-Type": "image/jpeg" },
		});
	};
	const client = new Navidrome(account, request);
	const load = async (size, c = client) =>
		c.media(new Request("sawnic://cover/?id=ar-1%26a&size=" + size));
	assert.equal((await load(320)).status, 404);
	assert.equal(await (await load(320)).text(), "portrait-2");
	assert.equal(await (await load(1024)).text(), "portrait-3");
	assert.equal(await (await load(320)).text(), "portrait-2");
	assert.equal(
		await (
			await load(320, new Navidrome({ ...account, user: "other" }, request))
		).text(),
		"portrait-4",
	);
	client.clearPortraits();
	assert.equal(await (await load(320)).text(), "portrait-5");
	assert.deepEqual(sizes, ["320", "320", "1024", "320", "320"]);
});

test("Chart requests use authenticated form posts with repeated IDs and no URL credentials", async () => {
	const client = new Navidrome(account, (url, opts) => {
		assert.equal(url, "https://music.example.org/base/rest/getSawnicCharts.view");
		assert.equal(opts.method, "POST");
		assert.equal(opts.redirect, "error");
		assert.deepEqual(opts.body.getAll("id"), ["one", "two"]);
		assert.equal(opts.body.has("period"), false);
		assert.equal(opts.body.get("u"), account.user);
		assert.ok(opts.body.get("t"));
		return Response.json({
			"subsonic-response": { status: "ok", charts: { songs: [["one", 4]] } },
		});
	});
	assert.deepEqual(await client.charts(["one", "two"]), [["one", 4]]);
	assert.equal(await client.charts(Array(251).fill("a")), null);
	const [track] = client.normalizeTracks([{ id: "one", suffix: "flac", bitRate: 928 }]);
	assert.equal(track.format, "flac");
	assert.equal(track.bitRate, 928);
});

test("same-length playlist edits trigger a metadata refresh without a catalog scan", async () => {
	const client = new Navidrome(account);
	let changed = "2026-01-01T12:00:00Z";
	client.revision = async () => JSON.stringify(["test", 1]);
	client.call = async (name) => {
		if (name === "getPlaylists")
			return { playlists: { playlist: [{ id: "p", name: "Set", songCount: 2, changed }] } };
		if (name === "search3") throw Error("Unexpected catalog scan");
		return {};
	};
	const tracks = [{ remote: "a" }];
	client.restore({
		revision: await client.revision(),
		savedAt: Date.now(),
		tracks,
		meta: await client.userData(),
	});
	assert.equal(await client.sync(tracks), null);
	client.lastLoad = 0;
	changed = "2026-01-01T12:01:00Z";
	const next = await client.sync(tracks);
	assert.equal(next.tracks, tracks);
	assert.equal(next.playlists[0].changed, changed);
});

test("Only Top Charts sends one explicit period, including the all-time override", async () => {
	const requested = [];
	const client = new Navidrome(account, (url, opts) => {
		assert.equal(url, "https://music.example.org/base/rest/getSawnicCharts.view");
		assert.equal(opts.method, "POST");
		assert.ok(opts.body.get("t"));
		const period = opts.body.get("period");
		requested.push(period);
		assert.deepEqual(opts.body.getAll("period"), [period]);
		assert.equal(opts.body.has("days"), false);
		assert.equal(opts.body.has("id"), false);
		return Response.json({
			"subsonic-response": { status: "ok", charts: { period, songs: [["one", 4]] } },
		});
	});
	for (const period of ["7d", "30d", "all"]) {
		assert.deepEqual(await client.charts([], period), { period, songs: [["one", 4]] });
	}
	assert.equal(await client.charts(["one"], "7d"), null);
	assert.equal(await client.charts([], "91d"), null);
	assert.deepEqual(requested, ["7d", "30d", "all"]);
});
