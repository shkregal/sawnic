import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter, once } from "node:events";
import { connect } from "node:net";
import { readFileSync, mkdtempSync, rmdirSync } from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { desktopControls, previewSocket } from "./controls.mjs";

test("Windows thumbnail and tray route play, pause and track commands even while minimized", () => {
	const win = new EventEmitter(),
		ipc = {},
		actions = [];
	let buttons = [],
		menu = [];
	win.isVisible = () => false;
	win.isMinimized = () => true;
	win.isDestroyed = () => false;
	win.webContents = new EventEmitter();
	win.webContents.send = (id, key) => {
		assert.equal(id, "transport-action");
		actions.push(key);
	};
	win.setThumbarButtons = (items) => {
		buttons = items;
		return true;
	};
	const nativeImage = {
		createFromPath(file) {
			const icon = readFileSync(file);
			assert.equal(icon.subarray(1, 4).toString(), "PNG");
			return path.basename(file);
		},
	};
	const controls = desktopControls(
		win,
		(key, fn) => (ipc[key] = fn),
		nativeImage,
		() => (menu = controls.trayItems()),
		"win32",
	);
	const state = ipc["transport-state"];
	assert.deepEqual(controls.trayItems(), []);
	state(false);
	assert.deepEqual(
		buttons.map((b) => b.icon),
		["previoustrack.png", "play.png", "nexttrack.png"],
	);
	assert.equal(buttons[0].tooltip, "Previous track");
	buttons[1].click();
	state(true);
	assert.deepEqual(
		menu.slice(0, 3).map((item) => item.label),
		["Restart or previous track", "Pause", "Next track"],
	);
	assert.equal(buttons[1].icon, "pause.png");
	// Identical playback updates must not replace the controls under the cursor.
	const previousButtons = buttons;
	const previousMenu = menu;
	state(true);
	assert.strictEqual(buttons, previousButtons);
	assert.strictEqual(menu, previousMenu);
	menu[1].click();
	buttons[2].click();
	menu[0].click();
	assert.deepEqual(actions, ["play", "pause", "nexttrack", "previoustrack"]);
	controls.language("ru");
	assert.equal(buttons[1].tooltip, "Пауза");
	assert.equal(buttons[0].tooltip, "С начала или предыдущий трек");
	state(true, "previous");
	assert.equal(buttons[0].tooltip, "Предыдущий трек");
	assert.equal(menu[0].label, "Предыдущий трек");
	state(false, "restart");
	assert.equal(buttons[0].tooltip, "Воспроизвести с начала");
	assert.equal(menu[0].label, buttons[0].tooltip);
	buttons[0].click();
	assert.equal(actions.at(-1), "previoustrack");
	state(true, "restart");
	assert.equal(menu[0].label, "Воспроизвести с начала");
	state(true, "auto");
	assert.equal(menu[0].label, "С начала или предыдущий трек");
	win.webContents.emit("did-start-loading");
	assert.deepEqual(menu, []);
	assert.deepEqual(buttons, []);
	controls.close();
});
test(
	"Cinnamon commands are ignored without a queue and update on playback changes",
	{ skip: process.platform !== "linux" },
	async (t) => {
		const dir = mkdtempSync(path.join(tmpdir(), "sawnic-panel-"));
		const actions = [];
		const server = previewSocket(dir, (action) => actions.push(action));
		const file = path.join(dir, "sawnic-" + process.pid + ".sock");
		let socket = connect(file);
		t.after(() => {
			socket.destroy();
			server.close();
			rmdirSync(dir);
		});
		const message = async () => String((await once(socket, "data"))[0]);
		assert.equal(await message(), "inactive\n");
		socket.end("=");
		await once(socket, "close");
		assert.deepEqual(actions, []);
		socket = connect(file);
		assert.equal(await message(), "inactive\n");
		const result = message();
		server.update(false);
		assert.equal(await result, "paused\n");
		socket.end("<=x>");
		await once(socket, "close");
		assert.deepEqual(actions, ["previoustrack", "play", "nexttrack"]);
	},
);
