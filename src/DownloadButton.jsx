import { useEffect, useState } from "react";
import { Download, CircleArrowDown, LoaderCircle, Trash2 } from "lucide-react";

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

export function DownloadButton({
	className,
	batch,
	ui,
	compact,
	notify,
	size = compact ? 20 : 17,
}) {
	const [confirm, setConfirm] = useState(false);
	useEffect(() => {
		if (!confirm) return;
		const timer = setTimeout(() => setConfirm(false), 4500);
		return () => clearTimeout(timer);
	}, [confirm]);
	const Icon = batch.working
		? LoaderCircle
		: batch.done
			? confirm
				? Trash2
				: DownloadedIcon
			: compact && batch.key
				? CircleArrowDown
				: Download;
	const label = batch.done && confirm ? ui.confirmOffline : batch.label;
	const showProgress = compact && batch.working && batch.progress > 0;
	const hint =
		compact && batch.working
			? ui.downloading
			: batch.done && !confirm && !batch.disabled
				? ui.removeDownload
				: label;
	return (
		<button
			type="button"
			className={compact ? "icon " + (className || "trackDownload") : className}
			disabled={batch.disabled}
			aria-pressed={batch.done}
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
				if (!batch.done) batch.start();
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
					className={batch.working ? "spin" : undefined}
				/>
			)}
			{!compact && label}
		</button>
	);
}
