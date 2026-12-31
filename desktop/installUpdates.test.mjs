import { test } from "node:test";
import assert from "node:assert/strict";
import { installationManager } from "./installUpdates.mjs";
import { EventEmitter } from "node:events";

test("install on quit requires consent, a matching version and a checksummed release", async () => {
	const updater = new EventEmitter();
	let downloads = 0;
	const file = {
		url: "Sawnic-0.4.3-Setup-x64.exe",
		sha512: Buffer.alloc(64).toString("base64"),
	};
	updater.checkForUpdates = async () => ({
		isUpdateAvailable: true,
		updateInfo: { version: "0.4.3", files: [file] },
	});
	updater.downloadUpdate = async () => {
		// electron-updater registers its on-quit hook when the download finishes.
		assert.equal(updater.autoInstallOnAppQuit, true);
		downloads++;
	};
	const states = [];
	const installer = installationManager(updater, (s) => states.push(s));
	await installer.offer("v0.4.4");
	assert.equal(downloads, 0);
	installer.enable(true);
	await installer.offer("v0.4.4");
	assert.equal(states.at(-1), "failed");
	assert.equal(downloads, 0);
	await installer.offer("v0.4.3");
	assert.equal(downloads, 1);
	assert.equal(states.at(-1), "ready");
	assert.equal(updater.autoInstallOnAppQuit, true);
	installer.enable(false);
	assert.equal(updater.autoInstallOnAppQuit, false);
	file.sha512 = "";
	installer.enable(true);
	await installer.offer("v0.4.3");
	assert.equal(downloads, 1);
	assert.equal(states.at(-1), "failed");
});

test("One-click installation is limited to the offered version and does not change automatic installation", async () => {
	const updater = new EventEmitter();
	const events = [];
	const states = [];
	updater.checkForUpdates = async () => ({
		isUpdateAvailable: true,
		updateInfo: {
			version: "0.5.4",
			files: [
				{
					url: "Sawnic-0.5.4-amd64.deb",
					sha512: Buffer.alloc(64).toString("base64"),
				},
			],
		},
	});
	updater.downloadUpdate = async () => events.push("download");
	updater.quitAndInstall = (silent, restart) => events.push([silent, restart]);
	const installer = installationManager(updater, (state) => states.push(state));
	await assert.rejects(installer.install("v0.5.4"));
	await installer.offer("v0.5.4");
	await assert.rejects(installer.install("v0.5.3"));
	assert.deepEqual(events, []);
	await Promise.all([installer.install("v0.5.4"), installer.install("v0.5.4")]);
	assert.deepEqual(events, ["download", [false, true]]);
	assert.equal(updater.autoInstallOnAppQuit, false);
});

test("An invalid or changed offer can never restart the app", async () => {
	const updater = new EventEmitter();
	updater.checkForUpdates = async () => ({ isUpdateAvailable: false });
	updater.quitAndInstall = () => assert.fail("unexpected installation");
	const installer = installationManager(updater, () => {});
	await installer.offer("v0.5.4");
	await assert.rejects(installer.install("v0.5.4"));
	await assert.rejects(installationManager(null, () => {}).install("v0.5.4"));
});

function mockUpdate() {
	const updater = new EventEmitter();
	updater.checkForUpdates = async () => ({
		isUpdateAvailable: true,
		updateInfo: {
			version: "0.6.2",
			files: [
				{ url: "Sawnic.AppImage", sha512: Buffer.alloc(64).toString("base64") },
			],
		},
	});
	updater.downloadUpdate = async () => {};
	updater.quitAndInstall = () => {};
	return updater;
}

test("A transient interrupted download recovers without flashing an installation failure", async () => {
	const updater = mockUpdate(),
		states = [];
	let attempts = 0,
		restarts = 0;
	updater.downloadUpdate = async () => {
		if (++attempts > 1) return;
		const err = Object.assign(new Error("network"), { code: "ECONNRESET" });
		updater.emit("error", err);
		throw err;
	};
	updater.quitAndInstall = () => restarts++;
	const installer = installationManager(updater, (s) => states.push(s));
	await installer.offer("v0.6.2");
	await installer.install("v0.6.2");
	assert.equal(attempts, 2);
	assert.equal(restarts, 1);
	assert.deepEqual(states, ["downloading", "installing"]);
});
test("A failed installer cannot leave a stale prepared file for the next try", async () => {
	const updater = mockUpdate();
	let downloads = 0,
		starts = 0;
	const states = [];
	updater.downloadUpdate = async () => {
		downloads++;
	};
	updater.quitAndInstall = () => {
		if (++starts === 1) updater.emit("error", new Error("could not launch"));
	};
	const installer = installationManager(updater, (s) => states.push(s));
	await installer.offer("v0.6.2");
	await assert.rejects(installer.install("v0.6.2"));
	assert.equal(states.at(-1), "failed");
	await installer.install("v0.6.2");
	assert.equal(downloads, 2);
	assert.equal(starts, 2);
});
test("No retry or restart on checksum failures", async () => {
	const updater = mockUpdate();
	let attempts = 0;
	updater.downloadUpdate = async () => {
		attempts++;
		throw new Error("checksum");
	};
	updater.quitAndInstall = () => assert.fail("unexpected restart");
	const installer = installationManager(updater, () => {});
	await installer.offer("v0.6.2");
	await assert.rejects(installer.install("v0.6.2"));
	assert.equal(attempts, 1);
});
