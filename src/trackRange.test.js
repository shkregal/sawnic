import { test } from "node:test";
import assert from "node:assert/strict";
import { rowAt, trackRange } from "./trackRange.js";

test("prepare a hundred more tracks as soon as row 60, 160, ... enters view", () => {
	for (const offset of [0, 100, 800]) {
		assert.equal(trackRange(1500, offset + 50, offset + 59).end, offset + 100);
		assert.equal(trackRange(1500, offset + 50, offset + 60).end, offset + 200);
	}
});

test("jumps, reverse scrolling and partial batches keep the visible tracks mounted", () => {
	for (const count of [0, 17, 100, 101, 501, 19813]) {
		for (const last of [1, 145, 19000, count, 170, 45]) {
			const first = Math.max(1, last - 14);
			const { start, end } = trackRange(count, first, last);
			assert.ok(0 <= start && start <= end && end <= count);
			assert.ok(start <= first - 1 && end >= Math.min(last, count));
			assert.ok(end - start <= 200);
		}
	}
});

test("a small reversal at the prefetch threshold does not remount a batch", () => {
	const first = trackRange(1000, 51, 60);
	assert.deepEqual(trackRange(1000, 50, 59, first), first);
	assert.deepEqual(trackRange(1000, 151, 160, first), { start: 100, end: 300 });
	assert.deepEqual(trackRange(8, 1, 10, first), { start: 0, end: 8 });
});

test("wrapped credits and fractional row heights use the measured boundaries", () => {
	const offsets = [0, 57, 149.5, 206.5];
	assert.equal(rowAt(offsets, 57, 57), 1);
	assert.equal(rowAt(offsets, 149.4, 57), 1);
	assert.equal(rowAt(offsets, 149.5, 57), 2);
	assert.equal(rowAt(offsets, 263.5, 57), 4);
	assert.equal(rowAt(offsets, -10, 57), -1);
});
