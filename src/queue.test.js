import { moveUpcoming, saveOrder, restoreOrder } from "./queue.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
	makeQueue,
	downloadedQueue,
	toggleShuffle,
	advance,
	enqueueNext,
	pruneQueue,
} from "./queue.js";

test("play next overrides shuffle, previous follows history and shuffle stops at the end", () => {
	let q = toggleShuffle(makeQueue([1, 2, 3, 4], 1));
	q = enqueueNext(q, 9);
	assert.equal(q.entries[q.index + 1].id, 9);
	const next = advance(q, 1, false, 0);
	assert.equal(next.entries[next.index].id, 9);
	assert.equal(advance(next, -1, false, 0).index, q.index);
	assert.deepEqual(
		toggleShuffle(q).entries.map((x) => x.id),
		[1, 2, 9, 3, 4],
	);
	q = { ...q, index: q.entries.length - 1 };
	assert.equal(advance(q, 1, true, 0), null);
	assert.equal(advance(q, 1, true, 1).index, 0);
	assert.equal(advance(q, 1, true, 2).index, q.index);
});

test("starting shuffle at a repeated song preserves all occurrences and plays each slot once", () => {
	let q = makeQueue([5, 2, 5, 8, 7], 2, true);
	assert.equal(q.entries[0].slot, 2);
	const seen = [];
	while (q) {
		seen.push(q.entries[q.index].slot);
		q = advance(q, 1, true, 0);
	}
	assert.deepEqual(seen.sort(), [0, 1, 2, 3, 4]);
});

test("library changes drop removed songs without interrupting the current track", () => {
	const q = makeQueue([1, 2, 3, 4, 5], 2);
	const after = pruneQueue(q, new Set([2, 4]));
	assert.deepEqual(
		after.entries.map((x) => x.id),
		[2, 3, 4],
	);
	assert.equal(after.entries[after.index].id, 3);
	assert.equal(advance(after, 1, false, 0).index, 2);
	assert.equal(pruneQueue(after, new Set([2, 4])), after);
});

test("dragging keeps the playing item fixed and queue restoration uses server IDs", () => {
	const library = ["a", "b", "c", "d"].map((remote) => ({
		remote,
		seconds: 90,
	}));
	const original = makeQueue([1, 0, 2, 3, 2], 1);
	assert.equal(moveUpcoming(original, 1, 3), original);
	const changed = moveUpcoming(original, 2, 3);
	assert.deepEqual(
		changed.entries.map((item) => item.id),
		[1, 0, 3, 2, 2],
	);
	const order = saveOrder(changed, library, 2);
	const point = { remote: "a", elapsed: 35, heard: 31, submitted: false };
	const data = {
		ids: [0, 1, 2],
		library: [library[3], library[2], library[0]],
	};
	const restored = restoreOrder(order, point, data);
	assert.deepEqual(
		restored.queue.entries.map((x) => x.id),
		[2, 0, 1, 1],
	);
	assert.equal(restored.queue.index, 0);
	assert.equal(restored.elapsed, 35);
	assert.equal(restored.repeat, 2);
	assert.equal(restoreOrder(order, point, { ...data, ids: [0, 1] }).elapsed, 0);
	assert.equal(restoreOrder(order, point, { ...data, ids: [] }), null);
});

test("Offline playback keeps duplicate slots, direction, shuffle and source", () => {
	const library = ["a", "b", "c", "d"].map((remote) => ({ remote }));
	const ids = [0, 1, 2, 1, 3],
		saved = new Set(["b", "d"]);
	const local = (queue, direction) =>
		downloadedQueue(queue, library, saved, direction);
	const first = local(makeQueue(ids));
	assert.deepEqual(
		first.entries.map((t) => t.slot),
		[1, 3, 4],
	);
	assert.equal(first.source, ids);
	assert.equal(first.index, 0);
	assert.equal(local(makeQueue(ids, 3)).index, 1);
	assert.equal(local(makeQueue(ids, 2), -1).index, 0);
	assert.equal(local(makeQueue(ids, 0), -1).index, 2);
	assert.equal(local(makeQueue(ids, 3, true)).entries[0].slot, 3);
	assert.equal(local(makeQueue([0, 2])), null);
});
