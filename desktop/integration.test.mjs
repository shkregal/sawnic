import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
	DiscordPresence,
	SAWNIC_ID,
	frame,
	socketPaths,
	activity,
} from "./discord.mjs";
import { readPreferences } from "./preferences.mjs";
import { startupManager, startupMode } from "./startup.mjs";

test("XDG startup writes a quoted command and removes it when disabled", (t) => {
	const dir = mkdtempSync(join(tmpdir(), "sawn-login-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	const manager = startupManager(
		{ isPackaged: false, getAppPath: () => "/home/example/Sawnic" },
		{
			platform: "linux",
			env: { XDG_CONFIG_HOME: dir },
			execPath: "/opt/Test Path/electron",
		},
	);
	assert.equal(manager.enabled(), false);
	manager.set(true);
	assert.equal(manager.enabled(), true);
	const file = join(dir, "autostart", "sawnic.desktop");
	assert.match(
		readFileSync(file, "utf8"),
		/Exec="\/opt\/Test Path\/electron" "--class=sawnic" "\/home\/example\/Sawnic" "--autostart"/,
	);
	manager.set(false);
	assert.equal(manager.enabled(), false);
});
test("AppImage startup uses the original file instead of the temporary mount", (t) => {
	const dir = mkdtempSync(join(tmpdir(), "sawn-image-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	const manager = startupManager(
		{ isPackaged: true },
		{
			platform: "linux",
			env: {
				XDG_CONFIG_HOME: dir,
				APPIMAGE: "/home/example/My Apps/Sawnic.AppImage",
			},
			execPath: "/tmp/.mount_random/sawnic",
		},
	);
	manager.set(true);
	const entry = readFileSync(join(dir, "autostart", "sawnic.desktop"), "utf8");
	assert.ok(
		entry.includes(
			'Exec="/home/example/My Apps/Sawnic.AppImage" "--class=sawnic" "--autostart"',
		),
	);
	assert.ok(!entry.includes(".mount_"));
});
test("Packaged Windows startup registers the current executable", () => {
	let registration;
	const manager = startupManager(
		{
			isPackaged: true,
			setLoginItemSettings: (options) => (registration = options),
			getLoginItemSettings: () => registration,
		},
		{ platform: "win32", execPath: "Sawnic.exe" },
	);
	manager.set(true);
	assert.deepEqual(registration, {
		openAtLogin: true,
		path: "Sawnic.exe",
		args: ["--autostart"],
	});
	manager.set(false);
	assert.equal(manager.enabled(), false);
});
test("Discord defaults on for new profiles and preserves saved choices", (t) => {
	const dir = mkdtempSync(join(tmpdir(), "sawn-prefs-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	const file = join(dir, "desktop.json");
	assert.equal(readPreferences(file).discord, true);
	for (const discord of [undefined, false, true]) {
		writeFileSync(file, JSON.stringify({ discord, startMinimized: true, closeToTray: false }));
		const prefs = readPreferences(file);
		assert.equal(prefs.discord, discord ?? true);
		assert.equal(prefs.startMinimized, true);
		assert.equal(prefs.closeToTray, false);
	}
	for (const invalid of ["{", "null", "[]", '{"discord":"false"}']) {
		writeFileSync(file, invalid);
		assert.equal(readPreferences(file).discord, false);
	}
});

test("Discord publishes only playback information, excluding any library URLs", () => {
	assert.equal(socketPaths("win32")[0], "\\\\.\\pipe\\discord-ipc-0");
	const playing = activity({
		title: "Sound",
		artist: "Singer",
		duration: 30,
		start: 10000,
		url: "https://example.org/private",
		user: "secret",
	});
	assert.deepEqual(playing, {
		type: 2,
		assets: { large_image: "sawnic", large_text: "Sawnic" },
		details: "Sound",
		state: "Singer",
		timestamps: { start: 10, end: 40 },
	});
	assert.equal(activity(null), null);
});
test("A legacy application ID cannot enable Discord presence", () => {
	const rpc = new DiscordPresence(() => {}, []);
	rpc.configure("1234567890123456789");
	assert.equal(rpc.status, "off");
});
test(
	"Local IPC handles fragmented READY, ping, updates, pause and disconnect",
	{ timeout: 5000 },
	async (t) => {
		const dir = mkdtempSync(join(tmpdir(), "sawn-ipc-"));
		const address =
			process.platform === "win32"
				? "\\\\.\\pipe\\sawn-test-" + process.pid
				: join(dir, "mock");
		const server = createServer();
		const statuses = [];
		const rpc = new DiscordPresence(
			(status) => statuses.push(status),
			[address],
		);
		let peer;
		t.after(() => {
			rpc.disconnect();
			peer?.destroy();
			server.close();
			rmSync(dir, { recursive: true, force: true });
		});
		server.listen(address);
		await once(server, "listening");
		const connected = once(server, "connection");
		rpc.configure(true);
		[peer] = await connected;
		const read = async () => {
			const [buf] = await once(peer, "data");
			return {
				op: buf.readUInt32LE(0),
				msg: JSON.parse(buf.toString("utf8", 8, 8 + buf.readUInt32LE(4))),
			};
		};
		const hello = await read();
		assert.deepEqual(hello, {
			op: 0,
			msg: { v: 1, client_id: SAWNIC_ID },
		});
		const ready = frame(1, { evt: "READY" });
		peer.write(ready.subarray(0, 5));
		setTimeout(
			() =>
				peer.write(Buffer.concat([ready.subarray(5), frame(3, { ping: 1 })])),
			20,
		);
		assert.deepEqual(await read(), { op: 4, msg: { ping: 1 } });
		rpc.update({ title: "Song", artist: "Artist" });
		const event = await read();
		assert.equal(event.msg.cmd, "SET_ACTIVITY");
		assert.equal(event.msg.args.activity.details, "Song");
		assert.equal(event.msg.args.activity.assets.large_image, "sawnic");
		peer.write(frame(1, { cmd: "SET_ACTIVITY", nonce: event.msg.nonce }));
		await new Promise((resolve) => setTimeout(resolve, 25));
		assert.equal(rpc.status, "sharing");
		rpc.update(null);
		assert.equal((await read()).msg.args.activity, null);
		rpc.configure(false);
		assert.equal(rpc.status, "off");
	},
);

test("Only a login launch can start hidden and it always has a way back", () => {
	const prefs = { startMinimized: true, closeToTray: true };
	assert.equal(startupMode(false, prefs, true), "show");
	assert.equal(
		startupMode(true, { ...prefs, startMinimized: false }, true),
		"show",
	);
	assert.equal(startupMode(true, prefs, true), "tray");
	assert.equal(startupMode(true, prefs, false), "minimize");
	assert.equal(
		startupMode(true, { ...prefs, closeToTray: false }, true),
		"minimize",
	);
});

test("AppImage autostart preserves extract-and-run mode without FUSE", (t) => {
	const dir = mkdtempSync(join(tmpdir(), "sawn-image-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	const manager = startupManager(
		{ isPackaged: true },
		{
			platform: "linux",
			env: {
				XDG_CONFIG_HOME: dir,
				APPIMAGE: "/home/test/Sawnic.AppImage",
				APPIMAGE_EXTRACT_AND_RUN: "1",
			},
		},
	);
	manager.set(true);
	assert.match(
		readFileSync(join(dir, "autostart", "sawnic.desktop"), "utf8"),
		/APPIMAGE_EXTRACT_AND_RUN=1" "\/home\/test\/Sawnic.AppImage"/,
	);
});
