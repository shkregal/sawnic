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

test("Only active download progress reaches the UI, without request details", async () => {
	const updater = mockUpdate();
	const states = [];
	const installer = installationManager(updater, (state, data) =>
		states.push({ state, ...data }),
	);
	updater.downloadUpdate = async () => {
		updater.emit("download-progress", { transferred: 50, total: 100, url: "private" });
	};
	await installer.offer("v0.6.2");
	await installer.install("v0.6.2");
	updater.emit("download-progress", { transferred: 100, total: 100 });
	assert.deepEqual(states, [
		{ state: "downloading" },
		{ state: "downloading", transferred: 50, total: 100 },
		{ state: "installing" },
	]);
});

function debUpdate() {
	const updater = mockUpdate();
	const states = [], events = [];
	const file = {
		url: "Sawnic-0.6.5-amd64.deb",
		sha512: Buffer.alloc(64).toString("base64"),
	};
	updater.setFeedURL = ({ url }) => {
		assert.equal(url, "https://github.com/shkregal/sawnic/releases/download/v0.6.5/");
	};
	updater.checkForUpdates = async () => ({
		isUpdateAvailable: true,
		updateInfo: { version: "0.6.5", files: [file] },
	});
	updater.downloadUpdate = async () => {
		assert.equal(updater.autoInstallOnAppQuit, false);
		events.push("download");
		return ["/cache/" + file.url];
	};
	updater.quitAndInstall = () => events.push("default installer");
	const deb = {
		install: async () => events.push("install"),
		finish: (restart) => events.push(restart ? "restart" : "quit"),
		reveal: async (pkg) => events.push(pkg.path),
	};
	const installer = installationManager(
		updater,
		(state, data) => states.push({ state, ...data }),
		undefined,
		deb,
	);
	return { installer, deb, states, events, file, updater };
}

test("A DEB authorization failure leaves a verified package to retry or reveal, without a restart", async () => {
	const { installer, states, events, deb } = debUpdate();
	let first = true;
	deb.install = async () => {
		events.push("install");
		if (first) {
			first = false;
			throw Error("DEB_AUTH");
		}
	};
	await installer.offer("v0.6.5");
	await assert.rejects(installer.install("v0.6.5"));
	assert.deepEqual(states.at(-1), {
		state: "failed", reason: "updateAuth", canReveal: true,
	});
	await installer.reveal();
	await installer.install("v0.6.5");
	assert.deepEqual(events, [
		"download",
		"install",
		"/cache/Sawnic-0.6.5-amd64.deb",
		"install",
		"restart",
	]);
	await assert.rejects(installer.reveal());
});

test("DEB auto-install waits for full quit and never restarts or runs two installers", async () => {
	const { installer, events } = debUpdate();
	installer.enable(true);
	await installer.offer("v0.6.5");
	assert.deepEqual(events, ["download"]);
	const event = { preventDefault() { events.push("wait"); } };
	await installer.beforeQuit(event);
	await installer.beforeQuit(event);
	assert.deepEqual(events, ["download", "wait", "install", "quit"]);
});

test("DEB rejects unexpected files and drops cached packages on an offer change", async () => {
	const { installer, deb, file, events } = debUpdate();
	file.url = "Sawnic.AppImage";
	await installer.offer("v0.6.5");
	await assert.rejects(installer.install("v0.6.5"));
	assert.deepEqual(events, []);
	file.url = "Sawnic-0.6.5-amd64.deb";
	deb.install = async () => { throw Error("DEB_LOCK"); };
	await assert.rejects(installer.install("v0.6.5"));
	await installer.offer("v0.6.6");
	await assert.rejects(installer.reveal());
	await assert.rejects(installer.install("v0.6.5"));
});

test("Turning off automatic installation cancels the DEB quit action", async () => {
	const { installer, events } = debUpdate();
	installer.enable(true);
	await installer.offer("v0.6.5");
	installer.enable(false);
	await installer.beforeQuit({ preventDefault: () => assert.fail() });
	assert.deepEqual(events, ["download"]);
});

test("An interrupted DEB download reports its stage and does not offer a partial file", async () => {
	const { installer, updater, states, events } = debUpdate();
	updater.downloadUpdate = async () => {
		updater.emit("download-progress", { transferred: 16, total: 40 });
		throw Object.assign(Error("private path"), { code: "ENOSPC" });
	};
	await installer.offer("v0.6.5");
	await assert.rejects(installer.install("v0.6.5"));
	assert.deepEqual(states.at(-1), {
		state: "failed",
		reason: "updateSpace",
		canReveal: false,
	});
	assert.equal(updater.listenerCount("download-progress"), 0);
	await assert.rejects(installer.reveal());
	assert.deepEqual(events, []);
});
