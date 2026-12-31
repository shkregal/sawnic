// Older builds saved closeToTray=true even when only Discord or startup
// changed. Only false is unambiguously an explicit choice in those profiles.
export function closePreferences(saved = {}) {
	return {
		closeToTray: saved.closeToTray !== false,
		closeBehaviorChosen:
			saved.closeBehaviorChosen === true || saved.closeToTray === false,
	};
}

export function windowClose(win, { quitting, hasTray, preferences, save, quit }) {
	let pending = false;
	let ready = false;
	let responsive = true;
	win.on("unresponsive", () => { responsive = false; });
	win.on("responsive", () => { responsive = true; });
	win.webContents.on("did-start-loading", () => {
		pending = false;
		ready = false;
	});
	win.on("close", (event) => {
		if (quitting() || !hasTray() || !responsive || win.webContents.isCrashed()) return;
		const prefs = preferences();
		if (prefs.closeBehaviorChosen) {
			if (prefs.closeToTray) {
				event.preventDefault();
				win.hide();
			}
			return;
		}
		// During startup or a reload there may be no UI to answer the prompt.
		if (!ready || (!win.isVisible() && !win.isMinimized())) return;
		event.preventDefault();
		if (pending) return;
		pending = true;
		if (win.isMinimized()) win.restore();
		win.webContents.send("close-requested");
	});
	return {
		listen(active) {
			ready = active === true;
			if (!ready) pending = false;
		},
		choose(action) {
			if (!pending || quitting()) return;
			if (action === "cancel") {
				pending = false;
				return;
			}
			if (action !== "tray" && action !== "quit") throw Error("api");
			const toTray = action === "tray";
			if (toTray && !hasTray()) throw Error("storage");
			save(toTray);
			pending = false;
			if (toTray) win.hide();
			else quit();
		},
	};
}
