import { test } from "node:test";
import assert from "node:assert/strict";
import { desktopAction, playerPosition } from "./connect.js";
import { makeQueue } from "./queue.js";

function fixture() {
	const library = ["one", "two", "three"].map((remote) => ({ remote }));
	const data = { toIds: (ids) => ids.map((x) => library.findIndex((t) => t.remote === x)).filter((i) => i >= 0) };
	const c = {
		library, data, playback: makeQueue([0, 1, 0, 2], 1), total: 32, version: 8, repeat: 2,
		seek: (n) => c.position = n,
		setPlayback: (q) => c.playback = q,
		playQueue: (q) => c.playback = q,
		setRepeat: (n) => c.repeat = n,
	};
	return c;
}

test("Connect advances only a playing, buffered track at the desktop rate", () => {
	const s = { position: 1000, duration: 5000, playing: true, ready: true, speed: 1.5 };
	assert.equal(playerPosition(s, 800), 2200);
	assert.equal(playerPosition(s, 3000), 5000);
	assert.equal(playerPosition({ ...s, ready: false }, 3000), 1000);
	assert.equal(playerPosition({ ...s, playing: false }, 3000), 1000);
});

test("Connect preserves duplicates, addresses absolute queue slots and clamps seeks", () => {
	const c = fixture();
	assert.deepEqual(desktopAction("queueIds", { version: 8 }, c).ids, ["one", "two", "one", "three"]);
	desktopAction("playAt", { index: 2, version: 8 }, c);
	assert.equal(c.playback.index, 2);
	desktopAction("seek", { index: 2, version: 8, ms: 98100 }, c);
	assert.equal(c.position, 32);
	desktopAction("repeat", {}, c);
	assert.equal(c.repeat, 0);
});

test("Connect rejects stale queue changes, missing songs and unknown commands", () => {
	const c = fixture(), old = c.playback;
	for (const [command, args] of [
		["editQueue", { version: 7, index: 1, edit: "clear" }],
		["seek", { version: 8, index: 0, ms: 7000 }],
		["playAt", { version: 8, index: 5 }],
		["queue", { index: 0, ids: ["one", "missing"] }],
		["constructor", {}],
	]) assert.deepEqual(desktopAction(command, args, c), { failed: true });
	assert.equal(c.playback, old);
	assert.equal(c.position, undefined);
});

test("Connect applies phone selections and queue edits to the desktop", () => {
	const c = fixture();
	desktopAction("queue", { ids: ["three", "two", "one"], index: 0 }, c);
	const edit = (args) => desktopAction("editQueue", { version: 8, index: 0, ...args }, c);
	edit({ edit: "next", id: "one" });
	edit({ edit: "move", from: 1, to: 2 });
	edit({ edit: "remove", from: 3 });
	assert.deepEqual(c.playback.entries.map((e) => e.id), [2, 1, 0]);
	edit({ edit: "clear" });
	assert.equal(c.playback.entries.length, 1);
	assert.equal(c.playback.autoStopped, true);
});
