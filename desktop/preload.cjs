const { contextBridge, ipcRenderer } = require("electron");
window.addEventListener("online", () => {
	ipcRenderer.invoke("flush-plays").catch(() => {});
});
contextBridge.exposeInMainWorld("sawnic", {
	autoInstall: (value) => ipcRenderer.invoke("auto-install", value),
	streamInfo: (callback) => {
		const listener = (_, source) => callback(source);
		ipcRenderer.on("stream-info", listener);
		return () => ipcRenderer.removeListener("stream-info", listener);
	},
	installState: (callback) => {
		const listener = (_, state) => callback(state);
		ipcRenderer.on("install-state", listener);
		return () => ipcRenderer.removeListener("install-state", listener);
	},
	appVersion: () => ipcRenderer.invoke("app-version"),
	checkUpdates: () => ipcRenderer.invoke("check-updates"),
	installUpdate: (tag) => ipcRenderer.invoke("install-update", tag),
	revealUpdate: () => ipcRenderer.invoke("reveal-update"),
	openRelease: () => ipcRenderer.invoke("open-release"),
	transportState: (value, previousMode) =>
		ipcRenderer.invoke("transport-state", value, previousMode),
	transportAction: (callback) => {
		const listener = (_, action) => callback(action);
		ipcRenderer.on("transport-action", listener);
		return () => ipcRenderer.removeListener("transport-action", listener);
	},
	onCloseRequested: (callback) => {
		const listener = () => callback();
		ipcRenderer.on("close-requested", listener);
		ipcRenderer.invoke("close-listen", true);
		return () => {
			ipcRenderer.removeListener("close-requested", listener);
			ipcRenderer.invoke("close-listen", false);
		};
	},
	chooseCloseAction: (action) => ipcRenderer.invoke("close-choice", action),
	desktopInfo: () => ipcRenderer.invoke("desktop-info"),
	desktopUpdate: (patch) => ipcRenderer.invoke("desktop-update", patch),
	desktopLanguage: (language) =>
		ipcRenderer.invoke("desktop-language", language),
	playback: (track) => ipcRenderer.invoke("playback", track),
	discordStatus: (callback) => {
		const listener = (_, status) => callback(status);
		ipcRenderer.on("discord-status", listener);
		return () => ipcRenderer.removeListener("discord-status", listener);
	},
	restore: () => ipcRenderer.invoke("restore"),
	connect: (account) => ipcRenderer.invoke("connect", account),
	disconnect: () => ipcRenderer.invoke("disconnect"),
	load: () => ipcRenderer.invoke("load"),
	downloadBytes: () => ipcRenderer.invoke("download-bytes"),
	clearDownloads: () => ipcRenderer.invoke("clear-downloads"),
	downloads: () => ipcRenderer.invoke("downloads"),
	download: async (id, save, progress) => {
		const listener = (_, track, fraction) => {
			if (track === id) progress(fraction);
		};
		if (save && progress) ipcRenderer.on("download-progress", listener);
		try {
			return await ipcRenderer.invoke("download", id, save);
		} finally {
			ipcRenderer.removeListener("download-progress", listener);
		}
	},
	sync: () => ipcRenderer.invoke("sync"),
	serverStatus: () => ipcRenderer.invoke("server-status"),
	lyrics: (id, artist, title) =>
		ipcRenderer.invoke("lyrics", id, artist, title),
	remember: (enabled) => ipcRenderer.invoke("remember", enabled),
	playlistChange: (change) => ipcRenderer.invoke("playlist-change", change),
	copyTrackLink: (id) => ipcRenderer.invoke("copy-track-link", id),
	reportPlay: (id, submission) =>
		ipcRenderer.invoke("report-play", id, submission),
	star: (id, value) => ipcRenderer.invoke("star", id, value),
	remote: (state) => ipcRenderer.invoke("remote", state),
	charts: (ids, period) => ipcRenderer.invoke("charts", ids, period),
	artistImages: () => ipcRenderer.invoke("artist-images"),
	discover: (id) => ipcRenderer.invoke("discover", id),
	playlist: (id) => ipcRenderer.invoke("playlist", id),
	progress: (callback) => {
		const listener = (_, count) => callback(count);
		ipcRenderer.on("progress", listener);
		return () => ipcRenderer.removeListener("progress", listener);
	},
});
