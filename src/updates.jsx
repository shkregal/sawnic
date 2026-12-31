import { createContext, useContext, useEffect, useState } from "react";
import { ArrowUpCircle, ExternalLink, RefreshCw, X } from "lucide-react";
import { useLocale } from "./locale";
import { usePreference } from "./usePreference";

import { useReleaseCheck } from "./useReleaseCheck";

const Updates = createContext(null);
const busy = (state) => state === "downloading" || state === "installing";

export function UpdatesProvider({ children }) {
	const { ui, format } = useLocale();
	const {
		automatic,
		setAutomatic,
		dismissed,
		dismiss,
		result,
		check,
		checking,
		error,
		setError,
	} = useReleaseCheck(window.sawnic.checkUpdates);
	const [install, setInstall] = usePreference("autoInstall", false);
	const [installer, setInstaller] = useState({
		supported: false,
		state: "idle",
	});
	useEffect(() => {
		let active = true;
		const stop = window.sawnic.installState((state) =>
			setInstaller((prev) => ({ ...prev, state })),
		);
		window.sawnic
			.autoInstall(automatic && install)
			.then((value) => {
				if (active) setInstaller(value);
			})
			.catch(() => {
				if (active) setInstaller({ supported: false, state: "idle" });
			});
		return () => {
			active = false;
			stop();
		};
	}, [automatic, install]);
	const [version, setVersion] = useState("");
	useEffect(() => {
		window.sawnic
			.appVersion()
			.then(setVersion)
			.catch(() => setError("updateFailed"));
	}, []);

	const tag = result.tag;
	const available =
		tag && format("updateAvailable", { version: tag.replace(/^v/, "") });
	async function updateNow() {
		setError("");
		try {
			await window.sawnic.installUpdate(tag);
		} catch {
			setError("installError");
		}
	}
	async function open() {
		try {
			await window.sawnic.openRelease();
			dismiss(tag);
			setError("");
		} catch {
			setError("releaseFailed");
		}
	}
	return (
		<Updates.Provider
			value={{
				automatic,
				setAutomatic,
				install,
				setInstall,
				installer,
				version,
				available,
				checking,
				check,
				updateNow,
				open,
				error,
				status: result.status,
			}}
		>
			{children}
			{automatic && tag && tag !== dismissed && (
				<aside className="updateNotice" role="status">
					<ArrowUpCircle size={23} aria-hidden="true" />
					<div>
						<strong>{available}</strong>
						<div className="updateActions">
							<UpdateAction />
							{installer.supported && !busy(installer.state) && (
								<button className="releaseLink" onClick={() => dismiss(tag)}>
									{ui.updateLater}
								</button>
							)}
						</div>
						{error && installer.state !== "failed" && (
							<small>{ui[error]}</small>
						)}
					</div>
					<button
						className="icon"
						aria-label={ui.close}
						onClick={() => dismiss(tag)}
					>
						<X size={18} />
					</button>
				</aside>
			)}
		</Updates.Provider>
	);
}

function UpdateAction() {
	const { ui } = useLocale();
	const { updateNow, installer, open, checking } = useContext(Updates);
	const { supported, state } = installer;
	return (
		<>
			{supported && (
				<>
					<small>
						{state === "idle" ? ui.installDesktop : ui["install_" + state]}
					</small>
					{!busy(state) && (
						<button
							className="updateNow"
							onClick={updateNow}
							disabled={checking}
						>
							{state === "ready" ? ui.installRestart : ui.updateNow}
						</button>
					)}
				</>
			)}
			{(!supported || state === "failed") && (
				<button className="releaseLink" onClick={open}>
					{ui.viewRelease} <ExternalLink size={14} />
				</button>
			)}
		</>
	);
}

export function AppVersion() {
	const { version } = useContext(Updates);
	return version ? (
		<small className="appVersion">Sawnic {version}</small>
	) : null;
}

export function UpdateSettings({ Toggle }) {
	const { ui } = useLocale();
	const {
		automatic,
		setAutomatic,
		install,
		setInstall,
		installer,
		available,
		checking,
		check,
		error,
		status,
	} = useContext(Updates);
	const message = checking
		? ui.checkingUpdates
		: error && installer.state !== "failed"
			? ui[error]
			: available ||
				(status === "current"
					? ui.upToDate
					: status === "empty"
						? ui.noReleases
						: "");
	return (
		<section className="updateSettings" aria-label={ui.updates}>
			<div className="updateHeading">
				<strong>{ui.updates}</strong>
				<button
					className="releaseLink"
					onClick={() => check(true)}
					disabled={checking || busy(installer.state)}
				>
					<RefreshCw size={14} className={checking ? "spin" : ""} />
					{ui.checkUpdates}
				</button>
			</div>
			{message && <small role="status">{message}</small>}
			{available && <UpdateAction />}
			<Toggle
				label={ui.autoCheck}
				description={ui.autoCheckHint}
				checked={automatic}
				onChange={(on) => {
					setAutomatic(on);
					if (!on) setInstall(false);
				}}
			/>
			<Toggle
				label={ui.autoInstall}
				description={
					!installer.supported
						? ui.installUnavailable
						: installer.state !== "idle"
							? ui["install_" + installer.state]
							: ui.installHint
				}
				checked={installer.supported && automatic && install}
				disabled={!installer.supported}
				onChange={(on) => {
					if (on) setAutomatic(true);
					setInstall(on);
				}}
			/>
		</section>
	);
}
