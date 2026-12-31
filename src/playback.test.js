import { test } from "node:test";
import assert from "node:assert/strict";
import {
	trackTime,
	shouldRestartTrack,
	safeSpeed,
	trackPlayback,
	playbackKey,
	updateTrackPlayback,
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

test("individual tracks keep independent settings while the feature is hidden", () => {
	const a = { speed: 0.85, preservePitch: false };
	const b = { speed: 1.25, preservePitch: true };
	const normal = { speed: 1, preservePitch: false };
	let rates = updateTrackPlayback([], "a", a);
	assert.deepEqual(trackPlayback(rates, "b", true), normal);
	rates = updateTrackPlayback(rates, "b", b);
	assert.deepEqual(trackPlayback(rates, "b", false), normal);
	assert.deepEqual(trackPlayback(rates, "b", true), b);
	assert.deepEqual(trackPlayback(rates, "a", true), a);
	rates = updateTrackPlayback(rates, "a", { speed: 1 });
	assert.deepEqual(rates, [{ key: "b", ...b }]);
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

test("shared speed follows the account across songs without replacing individual settings", () => {
	const account = { server: "https://demo.invalid", user: "one" };
	const key = (remote, shared) => playbackKey(account, remote, shared);
	const first = { speed: 0.85, preservePitch: true };
	const second = { speed: 1.25, preservePitch: false };
	const normal = { speed: 1, preservePitch: false };
	const legacy = JSON.stringify([account.server, account.user, "a"]);
	let saved = updateTrackPlayback([], legacy, first);
	saved = updateTrackPlayback(saved, key("b", false), second);
	const read = (id, shared) => trackPlayback(saved, key(id, shared), true);
	saved = updateTrackPlayback(saved, key("a", true), read("a", false));
	assert.deepEqual(read("b", true), first);
	assert.deepEqual(read("new", true), first);
	saved = updateTrackPlayback(saved, key("b", true), { speed: 1.5 });
	assert.deepEqual(read("a", true), { ...first, speed: 1.5 });
	assert.deepEqual(trackPlayback(saved, key("b", true), false), normal);
	for (const other of [{ ...account, user: "two" }, { ...account, server: "other" }]) {
		assert.deepEqual(trackPlayback(saved, playbackKey(other, "a", true), true), normal);
	}
	assert.deepEqual(read("a", false), first);
	assert.deepEqual(read("b", false), second);
	assert.deepEqual(read("new", false), normal);
	saved = updateTrackPlayback(saved, key("b", true), normal);
	assert.deepEqual(read("a", true), normal);
	assert.equal(saved.length, 2);
});
