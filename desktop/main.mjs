import { Downloads } from "./offline.mjs";
import { installationManager } from "./installUpdates.mjs";
import { debianInstaller } from "./debUpdate.mjs";
import { playlistChange, copyTrackLink, reportPlay } from "./actions.mjs";
import { releaseChecker } from "./updates.mjs";
import { desktopIntegration } from "./integration.mjs";
import {
	app,
	BrowserWindow,
	clipboard,
	protocol,
	ipcMain,
	safeStorage,
	shell,
	session,
} from "electron";
import { existsSync } from "node:fs";
import { readFile, writeFile, rm, rename } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Navidrome } from "./navidrome.mjs";

app.setName("Sawnic");
// Keep an existing profile intact when upgrading from the original client.
const previousProfile = path.join(app.getPath("appData"), "Sawn Music");
if (
	!app.commandLine.hasSwitch("user-data-dir") &&
	!existsSync(app.getPath("userData")) &&
	existsSync(previousProfile)
) {
	app.setPath("userData", previousProfile);
}
if (process.platform === "linux") app.setDesktopName("sawnic.desktop");
app.setAppUserModelId("space.sawn.sawnic");
protocol.registerSchemesAsPrivileged([
	{
		scheme: "sawnic",
		privileges: {
			standard: true,
			secure: true,
			stream: true,
			supportFetchAPI: true,
			corsEnabled: true,
		},
	},
]);
if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(start);
app.on("window-all-closed", () => app.quit());

async function start() {
	const icon = path.join(
		app.getAppPath(),
		"assets",
		process.platform === "win32" ? "icon.ico" : "icon.png",
	);
	const win = new BrowserWindow({
		width: 1420,
		height: 940,
		minWidth: 770,
		minHeight: 580,
		backgroundColor: "#111112",
		title: "Sawnic",
		icon,
		autoHideMenuBar: true,
		show: false,
		webPreferences: {
			preload: path.join(import.meta.dirname, "preload.cjs"),
			sandbox: true,
			contextIsolation: true,
			nodeIntegration: false,
		},
	});
	win.removeMenu();
	const page = path.join(app.getAppPath(), "dist/index.html");
	const file = path.join(app.getPath("userData"), "account.bin");
	let downloads;
	let client,
		remembered = false;
	const canSave = () =>
		safeStorage.isEncryptionAvailable() &&
		(process.platform !== "linux" ||
			safeStorage.getSelectedStorageBackend() !== "basic_text");
	const info = () => ({
		user: client?.account.user,
		server: client?.account.server,
		canSave: canSave(),
		remembered,
	});
	function handle(name, fn) {
		ipcMain.handle(name, async (e, ...args) => {
			if (
				e.sender !== win.webContents ||
				e.senderFrame !== win.webContents.mainFrame ||
				e.senderFrame.url !== pathToFileURL(page).href
			)
				throw new Error("untrusted");
			try {
				return await fn(...args);
			} catch (err) {
				throw new Error(
					[
						"login",
						"address",
						"empty",
						"pages",
						"api",
						"storage",
						"changed",
					].includes(err.message)
						? err.message
						: "offline",
				);
			}
		});
	}
	const updates = releaseChecker(app.getVersion(), (url) =>
		shell.openExternal(url),
	);
	let updater, deb;
	if (
		app.isPackaged &&
		(process.platform === "win32" ||
			(process.platform === "linux" &&
				(process.env.APPIMAGE ||
					existsSync(path.join(process.resourcesPath, "package-type")))))
	) {
		try {
			const { default: module } = await import("electron-updater");
			updater = module.autoUpdater;
			updater.logger = null;
			if (process.platform === "linux" && updater instanceof module.DebUpdater)
				deb = debianInstaller(app, shell);
		} catch {
			/* Manual release links still work without installer support. */
		}
	}
	// Keep just the last failure. Raw error messages can include signed URLs.
	function updateFailure(stage, error) {
		const code = String(
			error?.cause?.code || error?.code || error?.message || "",
		);
		const safeCode =
			/^(?:[A-Z_]{3,48}|net::ERR_[A-Z_]{3,48}|metadata|offline|api)$/.test(code)
				? code
				: "unknown";
		const entry = {
			date: new Date().toISOString(),
			version: app.getVersion(),
			stage,
			code: safeCode,
		};
		writeFile(
			path.join(app.getPath("userData"), "last-update-error.json"),
			JSON.stringify(entry),
			{ mode: 0o600 },
		).catch(() => {});
	}
	const installer = installationManager(
		updater,
		(state, details) => {
			if (!win.isDestroyed())
				win.webContents.send("install-state", { state, ...details });
		},
		updateFailure,
		deb,
	);
	if (deb) app.on("before-quit", installer.beforeQuit);
	handle("auto-install", (value) => installer.enable(value));
	handle("check-updates", async () => {
		const result = await updates.check().catch((error) => {
			updateFailure("check", error);
			throw error;
		});
		installer.offer(result.tag);
		return result;
	});
	handle("install-update", (tag) => installer.install(tag));
	handle("reveal-update", () => installer.reveal());
	handle("open-release", updates.open);
	handle("app-version", () => app.getVersion());
	const integration = desktopIntegration(win, handle, icon, async () => {
		await session.defaultSession.clearCache();
		client?.clearPortraits();
		await downloads?.clearCache();
		// Keep an in-memory login alive if the user did not save it to disk.
		if (!remembered && client) {
			win.reload();
			return;
		}
		const args = process.argv.slice(1).filter((arg) => arg !== "--autostart");
		if (app.isPackaged && process.platform === "linux" && process.env.APPIMAGE)
			app.relaunch({ execPath: process.env.APPIMAGE, args });
		else app.relaunch({ args });
		app.quit();
	});
	async function saveAccount(account, enabled) {
		try {
			if (enabled) {
				if (!canSave()) throw new Error("storage");
				await writeFile(
					file + ".tmp",
					safeStorage.encryptString(JSON.stringify(account)),
					{ mode: 0o600 },
				);
				await rename(file + ".tmp", file);
			} else await rm(file, { force: true });
			remembered = enabled;
		} catch {
			throw new Error("storage");
		}
	}
	handle("restore", async () => {
		if (!client) {
			try {
				const encrypted = await readFile(file);
				if (!canSave()) return { ...info(), restoreFailed: true };
				client = new Navidrome(
					JSON.parse(safeStorage.decryptString(encrypted)),
				);
				remembered = true;
			} catch (error) {
				if (error.code !== "ENOENT") return { ...info(), restoreFailed: true };
			}
		}
		return info();
	});
	handle("connect", async (input) => {
		let next;
		try {
			next = new Navidrome(input);
		} catch {
			throw new Error("address");
		}
		await next.call("ping");
		await saveAccount(next.account, input.remember === true);
		client = next;
		return info();
	});
	handle("remember", async (enabled) => {
		if (!client || typeof enabled !== "boolean") throw new Error("storage");
		await saveAccount(client.account, enabled);
		await downloads?.remember(enabled);
		return info();
	});
	handle("server-status", () => client.serverStatus());
	handle("sync", () => downloads.library(true));
	handle("download-bytes", () => downloads.downloadBytes());
	handle("clear-downloads", () => downloads.clearDownloads());
	handle("downloads", () => [...downloads.available.keys()]);
	handle("download", (id, save) => {
		const store = downloads;
		return store.change(id, save, (fraction) => {
			if (downloads === store && !win.isDestroyed())
				win.webContents.send("download-progress", id, fraction);
		});
	});
	handle("lyrics", (id, artist, title) => client.lyrics(id, artist, title));
	handle("load", async () => {
		downloads = new Downloads(app.getPath("userData"), client, remembered);
		await downloads.open();
		const data = await downloads.library(false, (n) => {
			if (!win.isDestroyed()) win.webContents.send("progress", n);
		});
		if (!app.isPackaged)
			console.info("Library loaded:", data.tracks.length, "tracks");
		return data;
	});
	handle("disconnect", async () => {
		await saveAccount(null, false);
		await downloads?.remember(false);
		integration.clear();
		client = undefined;
		downloads = undefined;
		return info();
	});
	handle("remote", (state) => client.remote(state));
	handle("charts", (ids, period) => client.charts(ids, period));
	handle("artist-images", () => client.artistImages());
	handle("discover", (id) => client.discover(id));
	handle("similar", async (artist) => {
		if (typeof artist !== "string" || !artist || artist.length > 512) return [];
		const result = await client.call(
			"getSimilarSongs2",
			{ id: artist, count: 60 },
			3500,
		);
		return (result.similarSongs2?.song ?? []).map((t) => t.id);
	});
	handle("playlist-change", (change) => playlistChange(client, change));
	handle("copy-track-link", (track) => copyTrackLink(client, track, clipboard));
	handle("report-play", (track, submission) =>
		reportPlay(client, track, submission),
	);
	handle("star", async (id, liked) => {
		if (typeof id !== "string" || typeof liked !== "boolean")
			throw new Error("api");
		await client.call(liked ? "star" : "unstar", { id });
	});
	handle("playlist", async (id) => {
		const { playlist } = await client.call("getPlaylist", { id });
		if (!playlist || (!playlist.entry && playlist.songCount > 0)) throw Error("api");
		return (playlist.entry ?? []).map((t) => t.id);
	});
	protocol.handle("sawnic", async (req) => {
		try {
			if (client) {
				const response = await (downloads ?? client).media(req);
				const url = new URL(req.url);
				if (response.ok && url.hostname === "stream" && !win.isDestroyed()) {
					const range = response.headers.get("content-range");
					const bytes = range
						? Number(range.split("/")[1])
						: response.status === 200 && Number(response.headers.get("content-length"));
					const id = url.searchParams.get("id");
					win.webContents.send("stream-info", {
						id,
						url: req.url,
						mime: response.headers.get("content-type"),
						bytes,
						downloadedMp3: !!downloads?.available.get(id)?.mp3,
						limit: url.searchParams.get("format") === "mp3" ? 320 : 0,
					});
				}
				return response;
			}
		} catch {}
		return new Response(null, { status: 404 });
	});
	session.defaultSession.setPermissionRequestHandler((_, __, cb) => cb(false));
	win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
	win.webContents.on("will-navigate", (e) => e.preventDefault());
	win.once("ready-to-show", integration.ready);
	await win.loadFile(page);
}
