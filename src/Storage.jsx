import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";

export function sizeLabel(bytes, language) {
	const scale = bytes >= 1e9 ? 3 : bytes >= 1e6 ? 2 : 1;
	return new Intl.NumberFormat(language, {
		style: "unit",
		unit: ["", "kilobyte", "megabyte", "gigabyte"][scale],
		maximumFractionDigits: scale === 3 ? 2 : 1,
	}).format(bytes / 1000 ** scale);
}

export function Storage({ files, ui, quantity, language }) {
	const [bytes, setBytes] = useState(null);
	const [confirm, setConfirm] = useState(false);
	const count = files.saved.size;
	const pending = files.jobs.size;
	useEffect(() => {
		let live = true;
		if (files.ready) {
			if (!count) setBytes(0);
			else
				files
					.bytes()
					.then((size) => {
						if (live) setBytes(size);
					})
					.catch(() => {
						if (live) setBytes(null);
					});
		}
		return () => {
			live = false;
		};
	}, [files.ready, files.saved]);
	const size = bytes == null ? "" : sizeLabel(bytes, language);
	return (
		<div className="storage">
			<div className="storageInfo">
				<div>
					{ui.storageTitle}
					<small>
						{[quantity("trackCount", count), size].filter(Boolean).join(" · ")}
					</small>
					{pending > 0 && (
						<small role="status">{files.waiting || ui.downloading} · {pending}</small>
					)}
				</div>
				{!confirm && (
					<button
						type="button"
						className="icon"
						title={ui.clearDownloads}
						aria-label={ui.clearDownloads}
						disabled={!files.ready || !(count || pending)}
						onClick={() => setConfirm(true)}
					>
						<Trash2 size={18} />
					</button>
				)}
			</div>
			{confirm && (
				<div
					className="storageConfirm"
					role="group"
					aria-label={ui.clearDownloads}
				>
					<small>{ui.clearDownloadsHint}</small>
					<div>
						<button type="button" onClick={() => setConfirm(false)}>
							{ui.cancel}
						</button>
						<button
							type="button"
							disabled={!files.ready}
							onClick={() => {
								setConfirm(false);
								files.clearDownloads();
							}}
						>
							{ui.clearDownloads}
						</button>
					</div>
				</div>
			)}
		</div>
	);
}
