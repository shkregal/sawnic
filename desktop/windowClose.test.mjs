import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { closePreferences, windowClose } from "./windowClose.mjs";

function setup(saved) {
	const events = [];
	const win = new EventEmitter();
	const contents = new EventEmitter();
	const state = {
		prefs: closePreferences(saved),
		quitting: false,
		tray: true,
		visible: true,
	};
	Object.assign(win, {
		isVisible: () => state.visible,
		isMinimized: () => false,
		hide: () => events.push("hide"),
		webContents: Object.assign(contents, {
			isCrashed: () => false,
			send: (name) => events.push(name),
		}),
	});
	const closing = windowClose(win, {
		quitting: () => state.quitting,
		hasTray: () => state.tray,
		preferences: () => state.prefs,
		save: (closeToTray) => {
			if (state.writeError) throw Error("storage");
			state.prefs = { closeToTray, closeBehaviorChosen: true };
			events.push("saved");
		},
		quit: () => events.push("quit"),
	});
	closing.listen(true);
	function close() {
		let blocked = false;
		win.emit("close", { preventDefault: () => { blocked = true; } });
		return blocked;
	}
	return { ...closing, win, close, events, state };
}

test("first window close prompts once, cancel and the settings link leave it undecided", () => {
	const { close, choose, state, events } = setup();
	assert.equal(close(), true);
	assert.equal(close(), true);
	assert.deepEqual(events, ["close-requested"]);
	choose("cancel");
	assert.equal(state.prefs.closeBehaviorChosen, false);
	choose("quit");
	assert.equal(close(), true);
	assert.deepEqual(events, ["close-requested", "close-requested"]);
});

test("quit or hide is saved before acting and applies on next launch", () => {
	for (const action of ["quit", "tray"]) {
		const { close, choose, state, events } = setup({ closeToTray: true });
		assert.equal(close(), true);
		choose(action);
		choose(action);
		const hide = action === "tray";
		assert.deepEqual(events, ["close-requested", "saved", hide ? "hide" : "quit"]);
		const next = setup(state.prefs);
		assert.equal(next.close(), hide);
		assert.deepEqual(next.events, hide ? ["hide"] : []);
	}
});

test("an existing opt-out, explicit quit, missing tray and crashed UI never intercept exit", () => {
	assert.equal(setup({ closeToTray: false }).close(), false);
	const { close, win, state, events } = setup();
	state.quitting = true;
	assert.equal(close(), false);
	state.quitting = false;
	state.tray = false;
	assert.equal(close(), false);
	state.tray = true;
	win.emit("unresponsive");
	assert.equal(close(), false);
	win.emit("responsive");
	win.webContents.isCrashed = () => true;
	assert.equal(close(), false);
	assert.deepEqual(events, []);
});

test("loading or reloading cannot trap a window waiting for a missing prompt", () => {
	const { close, listen, win, events } = setup();
	listen(false);
	assert.equal(close(), false);
	listen(true);
	assert.equal(close(), true);
	win.webContents.emit("did-start-loading");
	assert.equal(close(), false);
	listen(true);
	assert.equal(close(), true);
	assert.deepEqual(events, ["close-requested", "close-requested"]);
});

test("a failed save can be retried, with no silent hide or quit", () => {
	const { close, choose, state, events } = setup();
	close();
	assert.throws(() => choose("other"), /api/);
	state.writeError = true;
	assert.throws(() => choose("tray"), /storage/);
	assert.deepEqual(events, ["close-requested"]);
	state.writeError = false;
	choose("quit");
	assert.deepEqual(events, ["close-requested", "saved", "quit"]);
});
