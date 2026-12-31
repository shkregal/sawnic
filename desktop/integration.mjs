import { closePreferences, windowClose } from "./windowClose.mjs";
import { desktopControls } from "./controls.mjs";
import { app, dialog, Tray, Menu, nativeImage } from "electron";
import { readFileSync, writeFileSync, renameSync } from "node:fs";
import path from "node:path";
import { startupManager, startupMode } from "./startup.mjs";
import { DiscordPresence } from "./discord.mjs";

function readPreferences(file) {
	try {
		const saved = JSON.parse(readFileSync(file, "utf8"));
		return {
			...closePreferences(saved),
			startMinimized:
				typeof saved.startMinimized === "boolean"
					? saved.startMinimized
					: undefined,
			discord: saved.discord === true,
		};
	} catch {
		return { ...closePreferences(), discord: false };
	}
}

export function desktopIntegration(win, handle, icon, clearCache) {
	const file = path.join(app.getPath("userData"), "desktop.json");
	const startup = startupManager(app);
	const controls = desktopControls(win, handle, nativeImage, trayMenu);
	let prefs = readPreferences(file);
	// Older versions tied background startup to closing to tray.
	prefs.startMinimized ??= startup.enabled() && prefs.closeToTray;
	let quitting = false,
		tray,
		language = "en";
	const presence = new DiscordPresence((status) => {
		if (!win.isDestroyed()) win.webContents.send("discord-status", status);
	});
	const show = () => {
		if (win.isMinimized()) win.restore();
		win.show();
		win.focus();
	};
	let clearing = false;
	async function clearAndRestart() {
		if (clearing) return;
		clearing = true;
		try {
			const ru = language === "ru";
			const label = ru
				? "Очистить кэш и перезапустить"
				: "Clear cache and restart";
			const { response } = await dialog.showMessageBox({
				type: "question",
				title: "Sawnic",
				message: label + "?",
				detail: ru
					? "Каталог и обложки загрузятся заново. Вход, настройки и скачанные треки сохранятся."
					: "The library and artwork will reload. Your sign-in, settings and downloaded tracks will stay on this device.",
				buttons: [ru ? "Отмена" : "Cancel", label],
				defaultId: 0,
				cancelId: 0,
			});
			if (response === 1) {
				show();
				await clearCache();
			}
		} catch {
			dialog.showErrorBox(
				"Sawnic",
				language === "ru"
					? "Не удалось очистить кэш."
					: "Could not clear the cache.",
			);
		} finally {
			clearing = false;
		}
	}
	function trayMenu() {
		if (!tray || tray.isDestroyed()) return;
		const ru = language === "ru";
		tray.setContextMenu(
			Menu.buildFromTemplate([
				...controls.trayItems(),
				{ label: ru ? "Открыть Sawnic" : "Open Sawnic", click: show },
				{
					label: ru
						? "Очистить кэш и перезапустить"
						: "Clear cache and restart",
					click: clearAndRestart,
				},
				{ type: "separator" },
				{ label: ru ? "Выйти" : "Quit", click: () => app.quit() },
			]),
		);
	}
	try {
		const size = process.platform === "darwin" ? 18 : 32;
		tray = new Tray(
			nativeImage.createFromPath(icon).resize({ width: size, height: size }),
		);
		tray.setToolTip("Sawnic");
		tray.on("click", () => {
			if (quitting || win.isDestroyed()) return;
			if (win.isVisible() && !win.isMinimized()) win.hide();
			else show();
		});
		trayMenu();
	} catch {
		tray?.destroy();
		tray = null;
	}
	const hasTray = () => Boolean(tray && !tray.isDestroyed());
	const closing = windowClose(win, {
		quitting: () => quitting,
		hasTray,
		preferences: () => prefs,
		save: (closeToTray) => savePreferences({ closeToTray }),
		quit: () => app.quit(),
	});
	handle("close-listen", closing.listen);
	handle("close-choice", closing.choose);
	win.on("query-session-end", () => {
		quitting = true;
	});
	win.webContents.on("before-input-event", (event, input) => {
		if (
			input.type === "keyDown" &&
			input.key.toLowerCase() === "q" &&
			(input.control || input.meta)
		) {
			event.preventDefault();
			app.quit();
		}
	});
	win.webContents.on("render-process-gone", () => presence.update(null));
	win.webContents.on("did-start-loading", () => presence.update(null));
	app.on("second-instance", (_, argv) => {
		if (!argv.includes("--autostart")) show();
	});
	app.on("activate", show);
	app.on("before-quit", (event) => {
		if (event.defaultPrevented) return;
		quitting = true;
		presence.disconnect();
		controls.close();
	});
	app.on("will-quit", () => tray?.destroy());
	process.once("SIGTERM", () => app.quit());
	const info = () => ({
		...prefs,
		autostart: startup.enabled(),
		trayAvailable: hasTray(),
		status: presence.status,
	});
	handle("desktop-info", info);
	handle("desktop-language", (lang) => {
		language = lang === "ru" ? "ru" : "en";
		controls.language(language);
		trayMenu();
	});
	function savePreferences(patch) {
		if (typeof patch.autostart === "boolean") {
			startup.set(patch.autostart);
			if (startup.enabled() !== patch.autostart) throw new Error("storage");
		}
		const next = { ...prefs };
		if (typeof patch.startMinimized === "boolean")
			next.startMinimized = patch.startMinimized;
		if (typeof patch.closeToTray === "boolean") {
			next.closeToTray = patch.closeToTray;
			next.closeBehaviorChosen = true;
		}
		if (typeof patch.discord === "boolean") next.discord = patch.discord;
		writeFileSync(file + ".tmp", JSON.stringify(next), { mode: 0o600 });
		renameSync(file + ".tmp", file);
		prefs = next;
	}
	handle("desktop-update", (patch) => {
		savePreferences(patch);
		presence.configure(prefs.discord);
		return info();
	});
	handle("playback", (track) => {
		if (!track) {
			presence.update(null);
			return;
		}
		if (typeof track.title !== "string" || typeof track.artist !== "string")
			throw new Error("api");
		presence.update({
			title: track.title,
			artist: track.artist,
			start: track.start,
			duration: track.duration,
		});
	});
	presence.configure(prefs.discord);
	return {
		ready: () => {
			const mode = startupMode(
				process.argv.includes("--autostart"),
				prefs,
				hasTray(),
			);
			if (mode === "show") show();
			else if (mode === "minimize") {
				win.showInactive();
				win.minimize();
			}
		},
		clear: () => {
			controls.clear();
			presence.update(null);
		},
	};
}
