import { useLayoutEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { useLocale } from "./locale";

export function ClosePrompt({ openSettings }) {
	const { ui } = useLocale();
	const dialog = useRef(null);
	const quit = useRef(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState(false);
	const [canNavigate, setCanNavigate] = useState(false);

	useLayoutEffect(() => {
		const el = dialog.current;
		const stop = window.sawnic.onCloseRequested(() => {
			if (el.open) return;
			// Leave an unfinished playlist dialog intact underneath this one.
			setCanNavigate(!document.querySelector("dialog:modal"));
			setError(false);
			el.showModal();
			quit.current.focus({ preventScroll: true });
		});
		return () => {
			stop();
			el.close();
		};
	}, []);

	async function choose(action, after) {
		if (busy) return;
		setBusy(true);
		try {
			await window.sawnic.chooseCloseAction(action);
			dialog.current?.close();
			after?.();
		} catch {
			setError(true);
		} finally {
			setBusy(false);
		}
	}

	return (
		<dialog
			ref={dialog}
			className="closePrompt"
			aria-labelledby="closeQuestion"
			aria-describedby="closeExplanation"
			onCancel={(event) => {
				event.preventDefault();
				choose("cancel");
			}}
			onClick={(event) => {
				if (event.target === event.currentTarget) choose("cancel");
			}}
		>
			<div>
				<button
					className="icon"
					aria-label={ui.cancel}
					onClick={() => choose("cancel")}
					disabled={busy}
				>
					<X size={18} />
				</button>
				<h2 id="closeQuestion">{ui.closeQuestion}</h2>
				<p id="closeExplanation">
					<span>{ui.closeExplanation}</span>
					{ui.closeRemember}{" "}
					{openSettings && canNavigate ? (
						<button
							className="closeSettingsLink"
							disabled={busy}
							onClick={() => choose("cancel", openSettings)}
						>
							{ui.closeSettingsLink}
						</button>
					) : ui.closeSettingsLink}
					.
				</p>
				{error && <p role="alert">{ui.prefFailed}</p>}
				<div className="closeActions">
					<button disabled={busy} onClick={() => choose("tray")}>
						{ui.hideInTray}
					</button>
					<button ref={quit} disabled={busy} onClick={() => choose("quit")}>
						{ui.quitApp}
					</button>
				</div>
			</div>
		</dialog>
	);
}
