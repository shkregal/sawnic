import test from "node:test";
import assert from "node:assert/strict";
import { catalog } from "./library.js";
import { fetchChart, localChart, serverName } from "./charts.js";
import { createLocale } from "./i18n.js";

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
