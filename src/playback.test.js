import { test } from "node:test";
import assert from "node:assert/strict";
import {
	trackTime,
	shouldRestartTrack,
	safeSpeed,
	playbackSettings,
	readPlaybackSettings,
	shiftSpeed,
	pitchShift,
	playbackTiming,
} from "./playback.js";

test("track times use the same minute and second format on Home and in the player", () => {
	assert.equal(trackTime(0), "0:00");
	assert.equal(trackTime(59.9), "0:59");
	assert.equal(trackTime(185), "3:05");
	assert.equal(trackTime(3721), "62:01");
});

test("playback follows speed unless pitch is preserved", () => {
	assert.equal(pitchShift(0.85, false), -2.81);
	assert.equal(pitchShift(0.85, true), 0);
	assert.equal(pitchShift(0.5, false), -12);
	assert.equal(pitchShift(2, false), 12);
});

test("semitone steps do not accumulate slider rounding errors", () => {
	let rate = 1;
	for (let i = 1; i <= 12; i++) {
		rate = shiftSpeed(rate, -1);
		assert.equal(pitchShift(rate, false), -i);
	}
	for (let i = 0; i < 12; i++) rate = shiftSpeed(rate, 1);
	assert.equal(rate, 1);
	assert.equal(shiftSpeed(0.51, -1), 0.5);
	assert.equal(shiftSpeed(1.99, 1), 2);
});

test("invalid saved speeds restore normal playback", () => {
	for (const rate of [0, -1, 0.49, 2.01, Infinity, NaN, "1.5"])
		assert.equal(safeSpeed(rate), 1);
	assert.equal(safeSpeed(0.85), 0.85);
});

test("Discord uses wall clock time after a seek or speed change", () => {
	const audio = { currentTime: 30, duration: 180, playbackRate: 0.5 };
	assert.deepEqual(playbackTiming(audio, 0, 100000), {
		start: 40000,
		duration: 360,
	});
	audio.duration = NaN;
	audio.playbackRate = 2;
	assert.deepEqual(playbackTiming(audio, 180, 100000), {
		start: 85000,
		duration: 90,
	});
});

test("hiding the controls temporarily returns to normal speed and pitch", () => {
	const saved = { speed: 0.85, preservePitch: true };
	assert.deepEqual(playbackSettings(saved, false), { speed: 1, preservePitch: false });
	assert.deepEqual(playbackSettings(saved, true), saved);
});

test("Previous restarts only after three seconds and a second press goes back", () => {
	assert.equal(shouldRestartTrack(true, 2.999), false);
	assert.equal(shouldRestartTrack(true, 3), true);
	assert.equal(shouldRestartTrack(true, 120), true);
	assert.equal(shouldRestartTrack(true, 0), false);
	assert.equal(shouldRestartTrack(false, 120), false);
});

test("Previous can always skip or always restart regardless of progress", () => {
	for (const playing of [true, false]) {
		for (const seconds of [0, 1, 3, 90]) {
			assert.equal(shouldRestartTrack(playing, seconds, "previous"), false);
			assert.equal(shouldRestartTrack(playing, seconds, "restart"), true);
			assert.equal(
				shouldRestartTrack(playing, seconds, "auto"),
				shouldRestartTrack(playing, seconds),
			);
		}
	}
});

const profile = JSON.stringify(["https://demo.invalid", "one"]);
const normal = { speed: 1, preservePitch: false };
const shared = { speed: 0.85, preservePitch: true };
const legacy = {
	"sawn.trackRates": JSON.stringify([
		{ key: JSON.stringify(["https://demo.invalid", "one", "a"]), speed: 0.7 },
		{ key: profile, ...shared },
	]),
	["sawn.sameSpeed.sawn.queue." + profile]: "true",
};

function read(values, key = profile) {
	return readPlaybackSettings(key, { getItem: (name) => values[name] ?? null });
}

test("only the active shared speed migrates from 0.6.5", () => {
	assert.deepEqual(read(legacy), shared);
	for (const flag of [null, "false"]) {
		assert.deepEqual(read({ ...legacy, ["sawn.sameSpeed.sawn.queue." + profile]: flag }), normal);
	}
	assert.deepEqual(read({ ...legacy, "sawn.trackRates": "[]" }), normal);
});

test("saved playback speed is isolated by server and user and takes priority over old settings", () => {
	const current = { speed: 1.25, preservePitch: false };
	const values = { ...legacy, ["sawn.playback." + profile]: JSON.stringify(current) };
	assert.deepEqual(read(values), current);
	assert.deepEqual(read(values, JSON.stringify(["https://demo.invalid", "two"])), normal);
	assert.deepEqual(read(values, JSON.stringify(["https://other.invalid", "one"])), normal);
	values["sawn.playback." + profile] = JSON.stringify(normal);
	assert.deepEqual(read(values), normal);
});

test("missing, unreadable or damaged playback settings use normal speed", () => {
	assert.deepEqual(read({}), normal);
	for (const value of ["{", "null", '{"speed":12,"preservePitch":1}']) {
		assert.deepEqual(read({ ["sawn.playback." + profile]: value }), normal);
	}
	assert.deepEqual(readPlaybackSettings(profile, { getItem() { throw Error("offline"); } }), normal);
});
