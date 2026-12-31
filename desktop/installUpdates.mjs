import { retryNetwork } from "./updates.mjs";
// Download only after the user opts in and our release check finds a newer stable tag.
export function installationManager(updater, notify, report = () => {}) {
	let enabled = false;
	let manual, readyTag;
	let offer,
		state = "idle",
		pending;
	function status(next) {
		state = next;
		notify(state);
	}
	function failed(stage, error) {
		updater.autoInstallOnAppQuit = false;
		readyTag = undefined;
		report(stage, error);
		if (enabled || manual || state === "installing") status("failed");
	}
	if (updater) {
		updater.autoDownload = false;
		updater.autoInstallOnAppQuit = false;
		updater.allowPrerelease = false;
		updater.allowDowngrade = false;
		updater.on("error", (error) => {
			// Checks and downloads also reject their promise. Let schedule handle
			// those once, after any retry. quitAndInstall reports errors by event.
			if (state === "installing" || state === "ready") failed("install", error);
		});
	}
	async function prepare(tag) {
		status("downloading");
		const active = () => (enabled || !!manual) && offer === tag;
		const result = await retryNetwork(() => updater.checkForUpdates(), active);
		if (!active()) return;
		const info = result?.updateInfo;
		if (
			!result?.isUpdateAvailable ||
			info?.version !== tag.replace(/^v/, "") ||
			!info.files?.length ||
			!info.files.every(
				(file) =>
					/^[a-zA-Z0-9._-]+$/.test(file.url) &&
					/^[A-Za-z0-9+/]{86}==$/.test(file.sha512),
			)
		)
			throw new Error("metadata");
		// The updater attaches its quit handler before downloadUpdate resolves.
		updater.autoInstallOnAppQuit = enabled;
		await retryNetwork(
			() => updater.downloadUpdate(result.cancellationToken),
			active,
		);
		if (offer === tag && (enabled || manual)) {
			readyTag = tag;
			updater.autoInstallOnAppQuit = enabled;
			if (!manual) status("ready");
		}
	}
	function schedule() {
		if (
			!updater ||
			(!enabled && !manual) ||
			!offer ||
			pending ||
			readyTag === offer
		)
			return pending;
		const tag = offer;
		pending = prepare(tag)
			.catch((error) => {
				if (tag === offer) failed("prepare", error);
			})
			.finally(() => {
				pending = undefined;
			});
		return pending;
	}
	return {
		enable(value) {
			if (!updater) return { supported: false, state: "idle" };
			enabled = value === true;
			updater.autoInstallOnAppQuit = enabled && !!readyTag;
			if (!enabled && !manual) {
				readyTag = undefined;
				status("idle");
			} else if (offer && readyTag === offer) status("ready");
			else schedule();
			return { supported: true, state };
		},
		async install(tag) {
			if (!updater || !tag || tag !== offer) throw Error("metadata");
			if (manual || state === "installing") return manual;
			manual = Promise.resolve()
				.then(async () => {
					await schedule();
					if (tag !== offer || tag !== readyTag) throw Error("metadata");
					status("installing");
					try {
						updater.quitAndInstall(false, true);
					} catch (error) {
						failed("install", error);
					}
					if (state === "failed") throw Error("install");
				})
				.finally(() => {
					manual = undefined;
				});
			return manual;
		},
		offer(tag) {
			if (offer !== tag) {
				readyTag = undefined;
				if (updater) updater.autoInstallOnAppQuit = false;
				if (state !== "idle") status("idle");
			}
			offer = tag;
			return schedule();
		},
	};
}
