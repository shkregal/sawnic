import { test } from "node:test";
import assert from "node:assert/strict";
import { setImmediate as tick } from "node:timers/promises";
import { prepareMix } from "./mixRefresh.js";

const mix = { slots: [0, 3, 5], ids: [7, 4, 8, 1, 2, 6] };

test("refresh waits for decoding and preserves track order when one cover fails", async () => {
	const first = Promise.withResolvers();
	const updates = [];
	prepareMix(
		mix,
		async (slot) => {
			if (slot === 0) return first.promise;
			if (slot === 3) throw new Error("broken image");
			return true;
		},
		(next) => updates.push(next),
	);
	await tick();
	assert.deepEqual(updates, []);
	first.resolve(true);
	await tick();
	assert.deepEqual(updates, [{ ...mix, slots: [0, 5] }]);
	assert.equal(updates[0].ids, mix.ids);
});

test("refresh reports unavailable artwork without offering a blank mix", async () => {
	const results = [];
	prepareMix(
		mix,
		() => false,
		(next) => results.push(next),
	);
	await tick();
	assert.deepEqual(results, [null]);
});

test("a slide change cancels a pending refresh", async () => {
	const results = [];
	const cancel = prepareMix(
		mix,
		() => true,
		(next) => results.push(next),
	);
	cancel();
	await tick();
	assert.deepEqual(results, []);
});

test("timeout reveals available artwork only once even if missing covers arrive later", async () => {
	const late = Promise.withResolvers();
	const results = [];
	await new Promise((resolve) => {
		prepareMix(
			mix,
			(slot) => slot === 3 || late.promise,
			(next) => {
				results.push(next);
				resolve();
			},
			5,
		);
	});
	late.resolve(true);
	await tick();
	assert.deepEqual(results, [{ ...mix, slots: [3] }]);
});
