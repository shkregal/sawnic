import { useLayoutEffect, useRef, useState } from "react";
import { playlistDeletions } from "./playlistDeletion.js";

const empty = { hidden: new Set(), count: 0 };

export function usePlaylistDeletion({ session, submit, onDeleted, notify, ui }) {
	const queue = useRef(null);
	const [status, setStatus] = useState(empty);

	useLayoutEffect(() => {
		const current = playlistDeletions(setStatus);
		queue.current = current;
		setStatus(empty);
		return () => current.dispose();
	}, [session]);

	function schedule({ key, title }) {
		queue.current.schedule(
			key,
			() => submit({ action: "delete", key, name: title }),
			(error) => {
				if (!error) onDeleted(key);
				else notify(String(error).endsWith("changed") ? ui.listChanged : ui.deleteFailed);
			},
		);
	}

	return { ...status, schedule, undo: () => queue.current.undo() };
}

export function PlaylistToast({ message, deletion, ui, quantity }) {
	const { count, undo } = deletion;
	if (!message && !count) return null;
	return (
		<div className={count ? "toast playlistUndo" : "toast"} role="status">
			{message && <div>{message}</div>}
			{!!count && (
				<div className="undoRow">
					<span>{count === 1 ? ui.playlistDeleted : quantity("playlistsDeleted", count)}</span>
					<button type="button" onClick={undo}>
						{count === 1 ? ui.undo : ui.undoAll}
					</button>
				</div>
			)}
		</div>
	);
}
