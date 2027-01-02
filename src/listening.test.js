import { test } from "node:test";
import assert from "node:assert/strict";
import { listenState, recordProgress } from "./listening.js";

test("a play is submitted once at 33% of the track", () => {
	const state = listenState();
	const at = (currentTime) => recordProgress(state, { currentTime }, 120);
	assert.equal(at(0), false);
	assert.equal(at(30), false);
	assert.equal(at(39.599), false);
	assert.equal(at(39.6), true);
	assert.equal(at(120), false);
});

test("seeking is not listening and a restored play is not counted twice", () => {
	const state = listenState();
	const at = (currentTime, seeking = false) =>
		recordProgress(state, { currentTime, seeking }, 120);
	at(0);
	at(15);
	at(110, true);
	assert.equal(at(111), false);
	assert.equal(state.heard, 15);
	at(20, true);
	at(20);
	assert.equal(at(44.599), false);
	assert.equal(at(44.6), true);
	const restored = listenState(state);
	assert.equal(recordProgress(restored, { currentTime: 44.6 }, 120), false);
	assert.equal(recordProgress(restored, { currentTime: 120 }, 120), false);
});

test("a resumed long track still requires 33% even past four minutes", () => {
	const state = listenState();
	recordProgress(state, { currentTime: 0 }, 1200);
	assert.equal(recordProgress(state, { currentTime: 240 }, 1200), false);
	const restored = listenState(state);
	const at = (currentTime) => recordProgress(restored, { currentTime }, 1200);
	assert.equal(at(240), false);
	assert.equal(at(300), false);
	assert.equal(at(395.999), false);
	assert.equal(at(396), true);
});

test("an unknown duration cannot trigger a submission", () => {
	const state = listenState({ heard: 90 });
	for (const duration of [0, -1, NaN, Infinity, undefined])
		assert.equal(recordProgress(state, { currentTime: 90 }, duration), false);
	assert.equal(recordProgress(state, { currentTime: 90 }, 120), true);
});
