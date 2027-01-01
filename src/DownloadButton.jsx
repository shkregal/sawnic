import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Download, CircleArrowDown, Clock3, LoaderCircle, Trash2, X } from "lucide-react";

export function DownloadedIcon({ size = 24, ...props }) {
	return (
		<svg width={size} height={size} viewBox="0 0 24 24" {...props}>
			<circle cx="12" cy="12" r="11" fill="currentColor" />
			<path
				d="M12 6v11m-5-5 5 5 5-5"
				fill="none"
				stroke="var(--base)"
				strokeWidth="2.4"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
		</svg>
	);
}

function ProgressRing({ progress, size }) {
	return (
		<svg
			aria-hidden="true"
			width={size}
			height={size}
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeLinecap="round"
			strokeLinejoin="round"
		>
			<circle cx="12" cy="12" r="10" opacity=".22" />
			<circle
				cx="12"
				cy="12"
				r="10"
				pathLength="1"
				strokeDasharray="1"
				strokeDashoffset={1 - progress}
				transform="rotate(-90 12 12)"
			/>
			<path d="M12 7.5v9m-4-4 4 4 4-4" />
		</svg>
	);
}

function DownloadOptions({ batch, ui, close }) {
	const dialog = useRef(null);
	const [removing, setRemoving] = useState(false);
	useLayoutEffect(() => {
		const el = dialog.current;
		el.showModal();
		return () => el.close();
	}, []);
	return (
		<dialog
			ref={dialog}
			className="playlistActionDialog downloadDialog"
			aria-labelledby="downloadTitle"
			onClose={close}
			onClick={(event) => {
				if (event.target === event.currentTarget) close();
			}}
		>
			<div>
				<div className="downloadHeading">
					<h2 id="downloadTitle">{removing ? ui.confirmOffline : batch.title}</h2>
					<button type="button" aria-label={ui.close} onClick={close}>
						<X size={20} />
					</button>
				</div>
				{removing ? (
					<>
						<p>{ui.stopAndRemoveHint}</p>
						<div className="playlistDialogActions">
							<button type="button" onClick={() => setRemoving(false)}>
								{ui.cancel}
							</button>
							<button type="button" className="confirmDelete" onClick={() => {
								batch.remove();
								close();
							}}>
								{ui.deleteButton}
							</button>
						</div>
					</>
				) : (
					<>
						<small className="downloadCount" role="status">
							{batch.waiting || ui.filesOnDevice} · {batch.count} / {batch.total}
						</small>
						<button
							type="button"
							className="downloadSwitch"
							role="switch"
							aria-checked={batch.following}
							aria-describedby="autoHint"
							disabled={!batch.canFetch && !batch.following}
							onClick={() => batch.follow(!batch.following)}
						>
							{ui.autoDownloadShort}
						</button>
						<p id="autoHint">{ui.syncHint}</p>
						{batch.canFetch && batch.following && !batch.done && !batch.working && (
							<button type="button" className="fillMissing" onClick={() => {
								batch.follow(true);
								close();
							}}>
								<CircleArrowDown size={18} />
								{ui.downloadMissing}
							</button>
						)}
						<button type="button" className="removeCopies" onClick={() => setRemoving(true)}>
							<Trash2 size={17} />
							{ui.removeDownload}
						</button>
					</>
				)}
			</div>
		</dialog>
	);
}

export function DownloadButton({
	className,
	batch,
	ui,
	compact,
	notify,
	size = compact ? 20 : 17,
}) {
	const [confirm, setConfirm] = useState(false);
	const [options, setOptions] = useState(false);
	useEffect(() => {
		if (!confirm) return;
		const timer = setTimeout(() => setConfirm(false), 4500);
		return () => clearTimeout(timer);
	}, [confirm]);
	useEffect(() => {
		if (!batch.manage) setOptions(false);
	}, [batch.manage]);
	const Icon = batch.working
		? batch.waiting ? Clock3 : LoaderCircle
		: batch.done
			? confirm
				? Trash2
				: DownloadedIcon
			: compact && batch.key
				? CircleArrowDown
				: Download;
	const label = batch.done && confirm ? ui.confirmOffline : batch.label;
	const showProgress = compact && batch.working && !batch.waiting && batch.progress > 0;
	const status = batch.waiting || (batch.working ? batch.label : ui.autoDownloadShort);
	let hint = label;
	if (batch.following) hint = status + " · " + ui.downloadOptions;
	else if (batch.manage) hint = ui.downloadOptions;
	else if (batch.syncable) hint = ui.startAutomatic;
	else if (compact && batch.working) hint = ui.downloading;
	else if (batch.done && !confirm && !batch.disabled) hint = ui.removeDownload;
	const button = (
		<button
			type="button"
			className={compact
				? "icon " + (className || "trackDownload") + (batch.following ? " autoCollection" : "")
				: className}
			disabled={batch.disabled}
			aria-pressed={batch.syncable ? batch.following : batch.done}
			aria-haspopup={batch.manage ? "dialog" : undefined}
			aria-busy={batch.working}
			aria-label={
				showProgress
					? hint + " " + Math.floor(batch.progress * 100) + "%"
					: compact
						? hint
						: undefined
			}
			title={hint}
			onClick={() => {
				if (batch.manage) setOptions(true);
				else if (!batch.done) batch.start();
				else if (!confirm) {
					setConfirm(true);
					if (compact) notify(ui.confirmOffline);
					return;
				} else batch.remove();
				setConfirm(false);
			}}
		>
			{showProgress ? (
				<ProgressRing progress={batch.progress} size={size} />
			) : (
				<Icon
					aria-hidden="true"
					size={size}
					className={batch.working && !batch.waiting ? "spin" : undefined}
				/>
			)}
			{batch.following && <span className="syncStatus">{status}</span>}
			{!compact && label}
		</button>
	);
	if (!batch.syncable) return button;
	return (
		<>
			{button}
			{options && batch.manage && (
				<DownloadOptions batch={batch} ui={ui} close={() => setOptions(false)} />
			)}
		</>
	);
}
