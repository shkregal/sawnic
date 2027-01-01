import { createContext, useContext, useEffect, useState } from "react";
import { ArrowUpCircle, ExternalLink, FolderOpen, X } from "lucide-react";
import { UpdateGroup } from "./SettingsGroup";
import { WhatsNew } from "./ReleaseNotes";
import { sizeLabel } from "./Storage";
import { useLocale } from "./locale";
import { usePreference } from "./usePreference";

import { useReleaseCheck } from "./useReleaseCheck";

const Updates = createContext(null);
const busy = (state) => state === "downloading" || state === "installing";

export function UpdatesProvider({ children }) {
	const locale = useLocale();
	const { ui, format } = locale;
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
		const stop = window.sawnic.installState((value) => {
			if (active) setInstaller({ supported: true, ...value });
		});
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
	async function reveal() {
		try {
			await window.sawnic.revealUpdate();
		} catch {
			setInstaller((prev) => ({
				...prev,
				reason: "updateRevealFailed",
				canReveal: false,
			}));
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
				result,
				available,
				checking,
				check,
				updateNow,
				reveal,
				open,
				error,
				status: result.status,
			}}
		>
			{children}
			{automatic && tag && tag !== dismissed && (
				<aside className="updateNotice" role="status">
					<div className="noticeHeading">
						<ArrowUpCircle size={22} aria-hidden="true" />
						<strong>{available}</strong>
						<button className="icon" aria-label={ui.close} onClick={() => dismiss(tag)}>
							<X size={18} />
						</button>
					</div>
					<WhatsNew result={result} locale={locale} />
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
				</aside>
			)}
		</Updates.Provider>
	);
}

function UpdateProgress({ transferred, total }) {
	const { ui, language } = useLocale();
	const known = total > 0;
	return (
		<div className="updateProgress">
			<div>
				<span>
					{known
						? sizeLabel(transferred, language) + " / " + sizeLabel(total, language)
						: ui.install_downloading}
				</span>
				{known && <strong>{Math.floor((transferred / total) * 100)}%</strong>}
			</div>
			<progress
				aria-label={ui.install_downloading}
				max={total}
				value={known ? transferred : undefined}
			/>
		</div>
	);
}

function UpdateAction() {
	const { ui } = useLocale();
	const { updateNow, reveal, installer, open, checking } = useContext(Updates);
	const { supported, state, reason, canReveal, deb } = installer;
	if (state === "downloading") return <UpdateProgress {...installer} />;
	const message = state === "idle"
		? "installDesktop"
		: state === "installing" && deb
			? "updateDeb"
			: reason || "install_" + state;
	return (
		<>
			{supported && (
				<>
					<small role="status">{ui[message]}</small>
					{!busy(state) && (
						<button
							className="updateNow"
							onClick={updateNow}
							disabled={checking}
						>
							{state === "ready"
								? ui.installRestart
								: state === "failed"
									? ui.retry
									: ui.updateNow}
						</button>
					)}
				</>
			)}
			{canReveal && (
				<button className="releaseLink" onClick={reveal}>
					<FolderOpen size={15} /> {ui.updateReveal}
				</button>
			)}
			{(!supported || (state === "failed" && !canReveal)) && (
				<button className="releaseLink" onClick={open}>
					{ui.viewRelease} <ExternalLink size={14} />
				</button>
			)}
		</>
	);
}

export function UpdateSettings({ Toggle }) {
	const locale = useLocale();
	const { ui } = locale;
	const {
		version,
		result,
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
		<UpdateGroup
			locale={locale}
			result={result}
			version={version}
			check={check}
			checking={checking}
			busy={busy(installer.state)}
		>
			{message && <small role="status">{message}</small>}
			{available && <WhatsNew result={result} locale={locale} />}
			{available && (
				<div className="updateActions">
					<UpdateAction />
				</div>
			)}
			<Toggle
				label={ui.autoCheck}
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
						: install
							? ui.installHint
							: null
				}
				checked={installer.supported && automatic && install}
				disabled={!installer.supported}
				onChange={(on) => {
					if (on) setAutomatic(true);
					setInstall(on);
				}}
			/>
		</UpdateGroup>
	);
}
