import { test } from "node:test";
import assert from "node:assert/strict";
import { playlistDeletions, undoDelay } from "./playlistDeletion.js";

function setup(t) {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	const states = [];
	const queue = playlistDeletions((state) => states.push(state));
	const requests = [];
	const results = [];
	function schedule(key, send = () => {}) {
		queue.schedule(key, () => {
			requests.push(key);
			return send();
		}, (error) => results.push([key, error]));
	}
	return {
		queue, requests, results, schedule,
		status: () => states.at(-1),
		tick: (ms) => t.mock.timers.tick(ms),
	};
}

test("undo keeps the original playlist without a delete or recreation request", (t) => {
	const { queue, schedule, status, tick, requests, results } = setup(t);
	schedule("a");
	assert.deepEqual(status(), { hidden: new Set(["a"]), count: 1 });
	tick(undoDelay - 1);
	queue.undo();
	queue.undo();
	tick(undoDelay);
	assert.deepEqual(requests, []);
	assert.deepEqual(results, []);
	assert.deepEqual(status(), { hidden: new Set(), count: 0 });
});

test("a second deletion extends the undo window for both playlists", (t) => {
	const { queue, schedule, status, tick, requests } = setup(t);
	schedule("a");
	tick(undoDelay - 1);
	schedule("b");
	schedule("a");
	tick(undoDelay - 1);
	assert.deepEqual(status(), { hidden: new Set(["a", "b"]), count: 2 });
	queue.undo();
	tick(undoDelay);
	assert.deepEqual(requests, []);
	assert.equal(status().hidden.size, 0);
});

test("expiry sends once and undo never restores a deletion already in flight", async (t) => {
	const { queue, schedule, status, tick, requests, results } = setup(t);
	let resolve;
	schedule("a", () => new Promise((done) => { resolve = done; }));
	tick(undoDelay);
	assert.deepEqual(requests, ["a"]);
	assert.deepEqual(status(), { hidden: new Set(["a"]), count: 0 });
	schedule("a");
	schedule("b");
	queue.undo();
	assert.deepEqual(status().hidden, new Set(["a"]));
	resolve();
	await Promise.resolve();
	assert.deepEqual(results, [["a", undefined]]);
	assert.deepEqual(status().hidden, new Set());
	tick(undoDelay);
	assert.deepEqual(requests, ["a"]);
});

test("failed requests expose the original again and allow a fresh attempt", async (t) => {
	const { schedule, status, tick, requests, results } = setup(t);
	schedule("a", () => Promise.reject("changed"));
	tick(undoDelay);
	await Promise.resolve();
	assert.deepEqual(results, [["a", "changed"]]);
	assert.equal(status().hidden.size, 0);
	schedule("a");
	tick(undoDelay);
	await Promise.resolve();
	assert.deepEqual(requests, ["a", "a"]);
	assert.deepEqual(results[1], ["a", undefined]);
});

test("ending a session cancels pending deletes and ignores late replies", async (t) => {
	const { queue, schedule, tick, requests, results } = setup(t);
	schedule("a");
	tick(undoDelay);
	schedule("b");
	queue.dispose();
	tick(undoDelay);
	await Promise.resolve();
	assert.deepEqual(requests, ["a"]);
	assert.deepEqual(results, []);
});
