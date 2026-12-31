import { releaseFeed, retryNetwork } from "./updates.mjs";

function failureReason(stage, error) {
	const code = error?.cause?.code || error?.code || error?.message || "";
	if (code === "DEB_AUTH") return "updateAuth";
	if (code === "DEB_LOCK") return "updateLocked";
	if (code === "ENOSPC") return "updateSpace";
	if (code === "DEB_INVALID" || /checksum|sha512|signature/i.test(code))
		return "updateInvalid";
	if (code === "metadata") return "updateMetadata";
	if (code === "DEB_VERSION") return "updateVersion";
	if (code === "DEB_INSTALL") return "updateDebFailed";
	if (stage === "install") return "install_failed";
	if (stage === "download") return "updateDownload";
	return "updateFailed";
}

// Download only after the user opts in and our release check finds a newer stable tag.
export function installationManager(
	updater,
	notify,
	report = () => {},
	deb = null,
) {
	let enabled = false;
	let manual, readyTag, debFile, offer, pending;
	let state = "idle",
		details = {},
		applying = false;
	function status(next, data = {}) {
		state = next;
		details = data;
		notify(state, details);
	}
	function failed(stage, error) {
		updater.autoInstallOnAppQuit = false;
		readyTag = undefined;
		report(stage, error);
		const reason = failureReason(stage, error);
		if (
			stage !== "install" ||
			reason === "updateInvalid" ||
			error?.code === "ENOENT"
		)
			debFile = undefined;
		if (enabled || manual || state === "installing")
			status("failed", { reason, canReveal: !!debFile });
	}
	if (updater) {
		updater.autoDownload = false;
		updater.autoInstallOnAppQuit = false;
		updater.allowPrerelease = false;
		updater.allowDowngrade = false;
		updater.on("error", (error) => {
			// Check and download promises also reject. Handle those once, after retry.
			if (state === "installing" || state === "ready") failed("install", error);
		});
	}
	async function prepare(tag) {
		status("downloading");
		const active = () => (enabled || !!manual) && offer === tag;
		if (deb) updater.setFeedURL(releaseFeed(tag));
		const result = await retryNetwork(() => updater.checkForUpdates(), active);
		if (!active()) return;
		const info = result?.updateInfo;
		const version = tag.replace(/^v/, "");
		if (
			!result?.isUpdateAvailable ||
			info?.version !== version ||
			!info.files?.length ||
			!info.files.every(
				(file) =>
					/^[a-zA-Z0-9._-]+$/.test(file.url) &&
					/^[A-Za-z0-9+/]{86}==$/.test(file.sha512),
			)
		)
			throw new Error("metadata");
		const file = deb && info.files.find(
			(f) => f.url === `Sawnic-${version}-amd64.deb`,
		);
		if (deb && !file) throw Error("metadata");
		// The updater attaches its quit handler before downloadUpdate resolves.
		updater.autoInstallOnAppQuit = !deb && enabled;
		function progress({ transferred, total }) {
			if (
				!active() ||
				!Number.isFinite(total) ||
				total <= 0 ||
				!Number.isFinite(transferred) ||
				transferred < 0
			)
				return;
			status("downloading", { transferred: Math.min(transferred, total), total });
		}
		updater.on("download-progress", progress);
		try {
			const files = await retryNetwork(
				() => updater.downloadUpdate(result.cancellationToken),
				active,
			);
			if (!active()) return;
			if (deb) {
				if (!files?.[0]) throw Error("metadata");
				debFile = { path: files[0], version, sha512: file.sha512 };
			}
			readyTag = tag;
			updater.autoInstallOnAppQuit = !deb && enabled;
			if (!manual) status("ready");
		} catch (error) {
			if (tag === offer) failed("download", error);
		} finally {
			updater.off("download-progress", progress);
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
				if (tag !== offer && enabled) schedule();
			});
		return pending;
	}
	async function applyDeb(restart) {
		applying = true;
		status("installing", { deb: true });
		try {
			await deb.install(debFile);
			readyTag = undefined;
			debFile = undefined;
		} catch (error) {
			failed("install", error);
			if (restart) throw Error("install");
			// A user who explicitly quit must still be able to leave.
		} finally {
			applying = false;
		}
		deb.finish(restart);
	}
	return {
		enable(value) {
			if (!updater) return { supported: false, state: "idle" };
			enabled = value === true;
			updater.autoInstallOnAppQuit = !deb && enabled && !!readyTag;
			if (!manual && state !== "installing") {
				if (!enabled && state !== "failed") {
					readyTag = undefined;
					debFile = undefined;
					status("idle");
				} else if (offer && readyTag === offer) status("ready");
				else schedule();
			}
			return { supported: true, state, ...details };
		},
		async install(tag) {
			if (!updater || !tag || tag !== offer) throw Error("metadata");
			if (manual || state === "installing") return manual;
			manual = Promise.resolve()
				.then(async () => {
					if (debFile && state === "failed") return applyDeb(true);
					await schedule();
					if (tag !== offer || tag !== readyTag) throw Error("metadata");
					if (deb) return applyDeb(true);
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
		beforeQuit(event) {
			if (!deb) return;
			if (applying) event.preventDefault();
			else if (enabled && readyTag && state === "ready" && !manual) {
				event.preventDefault();
				return applyDeb(false);
			}
		},
		async reveal() {
			if (!debFile || state !== "failed") throw Error("metadata");
			await deb.reveal(debFile);
		},
		offer(tag) {
			if (state === "installing") return;
			if (offer !== tag) {
				readyTag = undefined;
				debFile = undefined;
				if (updater) updater.autoInstallOnAppQuit = false;
				if (state !== "idle") status("idle");
			}
			offer = tag;
			return schedule();
		},
	};
}
