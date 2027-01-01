import test from "node:test";
import assert from "node:assert/strict";
import { catalog } from "./library.js";
import { chartPeriod, chartPeriods, chartTTL, fetchChart, incomingChartIds, localChart, prepareChartCovers, serverName, topChartCache } from "./charts.js";
import { createLocale } from "./i18n.js";

test("Top Charts defaults to a week and respects valid saved periods", () => {
	for (const value of [undefined, null, "", "obsolete"]) assert.equal(chartPeriod(value), "7d");
	for (const value of ["7d", "30d", "all"]) assert.equal(chartPeriod(value), value);
});

test("Chart switches reuse ranked rows and only stage new visible tracks", () => {
	assert.deepEqual(incomingChartIds([2, 1, 4], [1, 3, 2, 5]), [3, 5]);
	assert.deepEqual(incomingChartIds([2, 1], [1, 2]), []);
});

test("Switching waits for staged covers and tolerates missing artwork", async () => {
	const ready = Promise.withResolvers();
	const cover = { loading: "lazy", decode: () => ready.promise };
	const broken = { decode: async () => { throw Error("missing artwork"); } };
	let commits = 0;
	prepareChartCovers([cover, broken], () => commits++);
	await new Promise(setImmediate);
	assert.equal(cover.loading, "eager");
	assert.equal(commits, 0);
	ready.resolve();
	await new Promise(setImmediate);
	assert.equal(commits, 1);
});

test("Slow artwork cannot block a chart or commit a superseded period", async () => {
	const late = Promise.withResolvers();
	const cover = { decode: () => late.promise };
	const commits = [];
	const cancel = prepareChartCovers([cover], () => commits.push("stale"), 5);
	cancel();
	await new Promise((resolve) => {
		prepareChartCovers([cover], () => {
			commits.push("current");
			resolve();
		}, 5);
	});
	late.resolve();
	await new Promise(setImmediate);
	assert.deepEqual(commits, ["current"]);
});

test("Artist headlines use only the hostname of the connected server", () => {
	const host = serverName("https://listener:example@music.example.org:4533/base/?secret=hidden#test");
	assert.equal(host, "music.example.org");
	assert.equal(createLocale("ru").format("popularOn", { server: host }), "Популярное на music.example.org");
	assert.equal(createLocale("en").format("popularOn", { server: host }), "Popular on music.example.org");
	assert.equal(serverName("http://127.0.0.1:4533"), "127.0.0.1");
	assert.equal(serverName("unknown"), "");
	assert.equal(serverName("file:///example"), "");
});

test("Server ranking is separate from personal plays and restricted to available songs", async () => {
	const db = catalog({ tracks: [
		{ remote: "a", name: "One", artist: "A", album: "A", plays: 90 },
		{ remote: "b", name: "Two", artist: "B", album: "B", plays: 1 },
	] });
	const result = await fetchChart(async () => [
		["hidden", 2000], ["a", 100], ["b", 128], ["b", 128], ["bad", -1],
	]);
	const chart = localChart(result, db);
	assert.deepEqual(chart.ids, [1, 0]);
	assert.equal(chart.total, 228);
	assert.deepEqual(db.top, [0, 1]);
	assert.equal(db.library[0].plays, 90);
	assert.equal(localChart(null, db), null);
});

test("Artist totals use all songs once, including songs outside the top 50", async () => {
	const ids = Array.from({length: 501}, (_, i) => String(i));
	const sizes = [];
	const totals = await fetchChart(async (batch) => {
		sizes.push(batch.length);
		return batch.map((remote) => [remote, 10]);
	}, [...ids, "0"]);
	assert.deepEqual(sizes, [250, 250, 1]);
	assert.equal(totals.size, 501);
	assert.equal(await fetchChart(async () => null, ids), null);
	assert.equal(await fetchChart(async () => [], ids, () => true), null);
	assert.equal((await fetchChart(async () => [["guest", 5]], ["one"])).size, 0);
});

test("Chart periods use distinct cached rankings and share in-flight requests", async (t) => {
	let now = 100;
	t.mock.method(Date, "now", () => now);
	const calls = [];
	const load = async (ids, period) => {
		assert.deepEqual(ids, []);
		calls.push(period);
		return { period, songs: [[period, calls.length]] };
	};
	const cache = topChartCache(load);
	const first = cache("7d");
	assert.equal(cache("7d"), first);
	for (const period of chartPeriods) {
		const { entries, legacy } = await cache(period).result;
		assert.deepEqual([...entries.keys()], [period]);
		assert.equal(legacy, false);
	}
	assert.deepEqual(calls, ["7d", "30d", "all"]);
	now += chartTTL - 1;
	assert.equal(cache("7d"), first);
	now++;
	assert.notEqual(cache("7d"), first);
	assert.equal(calls.length, 4);
	assert.notEqual(topChartCache(load)("7d"), first);
});

test("An empty period, an old server, and a failed chart are distinct", async () => {
	const replies = [
		{ period: "all", songs: [["stale", 500]] },
		{ period: "30d", songs: Array(51).fill(["a", 9]) },
		null,
		{ period: "30d", songs: [] },
	];
	const cache = topChartCache(async () => replies.shift());
	for (let n = 0; n < 3; n++) await assert.rejects(cache("30d").result);
	assert.deepEqual(await cache("30d").result, { entries: new Map(), legacy: false });
	const old = topChartCache(async () => ({ songs: [["a", 43]] }));
	assert.deepEqual(await old("30d").result, { entries: new Map([["a", 43]]), legacy: true });
});

test("Failed requests can be retried without losing other periods", async () => {
	let failed = false;
	const cache = topChartCache(async (_, period) => {
		if (period === "7d" && !failed) {
			failed = true;
			throw Error("429");
		}
		return { period, songs: [["one", period === "7d" ? 7 : 100]] };
	});
	const lifetime = cache("all");
	await assert.rejects(cache("7d").result, /429/);
	assert.equal((await cache("7d").result).entries.get("one"), 7);
	assert.equal(cache("all"), lifetime);
});
