import test from "node:test";
import assert from "node:assert/strict";
import { qualityLabel } from "./quality.js";

const song = { format: "flac", bitRate: 934, seconds: 100 };
test("Audio labels use original kbps and omit missing fields", () => {
	assert.equal(qualityLabel(song, null, "кбит/с"), "FLAC · 934 кбит/с");
	assert.equal(qualityLabel({format:"mp3"}, {}, "kbps"), "MP3");
	assert.equal(qualityLabel({bitRate:0}, null, "kbps"), "");
});
test("A stream limit, actual bitrate and offline estimate are distinct", () => {
	const display = (info) => qualityLabel(song, info, "kbps");
	assert.equal(display({ limit: 128 }), "MP3 · ≤128 kbps");
	assert.equal(display({ limit: 320, mime: "audio/mpeg", bitRate: 188 }), "MP3 · 188 kbps");
	assert.equal(display({ downloadedMp3: true, bytes: 3900000 }), "MP3 · ≈312 kbps");
	assert.equal(display({ mime: "audio/opus; codecs=opus" }), "OPUS");
	assert.equal(display({ mime: "audio/flac", bytes: 1024 }), "FLAC · 934 kbps");
});
