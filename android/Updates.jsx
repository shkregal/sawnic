import { useLayoutEffect, useRef, useState } from "react";
import { Download, LoaderCircle } from "lucide-react";
import { UpdateGroup } from "../src/SettingsGroup";
import { WhatsNew } from "../src/ReleaseNotes";
import { version } from "../package.json";
import { selectRelease } from "../desktop/updates.mjs";
import { useReleaseCheck } from "../src/useReleaseCheck";

export function useMobileUpdate(checkLatest, install, locale) {
	const { ui, format } = locale;
	const check = useReleaseCheck(checkLatest);
	const [downloading, setDownloading] = useState(false);
	const { result, automatic, dismissed, dismiss, setError } = check;
	const { tag } = result;
	async function update() {
		if (downloading || !tag) return;
		setDownloading(true);
		setError("");
		try {
			await install("installUpdate", { tag });
			dismiss(tag);
		} catch (error) {
			setError(error === "installPermission" ? error : "installError");
		} finally {
			setDownloading(false);
		}
	}
	return {
		...check,
		downloading,
		update,
		ui,
		locale,
		available:
			tag && format("updateAvailable", { version: tag.replace(/^v/, "") }),
		visible: automatic && tag && tag !== dismissed,
		later: () => dismiss(tag),
	};
}

export async function mobileRelease(call) {
	return selectRelease(await call("checkUpdates"), version);
}

function UpdateAction({ state }) {
	const { ui, update, downloading } = state;
	return (
		<button
			className="primary"
			onClick={update}
			disabled={downloading || state.checking}
		>
			{downloading ? (
				<LoaderCircle aria-hidden="true" size={19} className="spin" />
			) : (
				<Download aria-hidden="true" size={19} />
			)}
			{downloading ? ui.install_downloading : ui.updateNow}
		</button>
	);
}

export function UpdateNotice({ state, children }) {
	const { ui, available, error, later, downloading } = state;
	const dialog = useRef(null);
	useLayoutEffect(() => {
		const node = dialog.current;
		node.showModal();
		node.querySelector("h2").focus({ preventScroll: true });
		return () => node.close();
	}, []);
	function cancel(event) {
		event.preventDefault();
		if (!downloading) later();
	}
	return (
		<dialog
			ref={dialog}
			className="mobileUpdateNotice"
			aria-labelledby="updateTitle"
			aria-describedby="updateMessage"
			onCancel={cancel}
			onClick={(event) => {
				if (event.target === event.currentTarget) cancel(event);
			}}
		>
			<div>
				{children}
				<h2 id="updateTitle" tabIndex={-1}>
					{available}
				</h2>
				<WhatsNew result={state.result} locale={state.locale} />
				<p id="updateMessage" role="status">
					{error ? ui[error] : ui.installMobile}
				</p>
				<UpdateAction state={state} />
				<button onClick={later} disabled={downloading}>
					{ui.updateLater}
				</button>
			</div>
		</dialog>
	);
}

export function UpdateSettings({ state, Switch }) {
	const { ui, check, checking, error, result, available } = state;
	const message = checking
		? ui.checkingUpdates
		: error
			? ui[error]
			: available ||
				(result.status === "current"
					? ui.upToDate
					: result.status === "empty"
						? ui.noReleases
						: "");
	return (
		<UpdateGroup
			locale={state.locale}
			result={result}
			version={version}
			check={check}
			checking={checking}
			busy={state.downloading}
			compact
		>
			{message && <small role="status">{message}</small>}
			{available && <WhatsNew result={result} locale={state.locale} />}
			{available && <UpdateAction state={state} />}
			<Switch
				label={ui.autoCheck}
				value={state.automatic}
				change={state.setAutomatic}
			/>
		</UpdateGroup>
	);
}
