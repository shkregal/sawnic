import { useEffect, useRef, useState } from "react";

const type = "application/x-sawnic-track";

// Keep the song inside this window. A drop never imports file paths,
// text from another application, or the queue's reorder handle.
export function usePlaylistDrag(data, enabled, add) {
	const source = useRef(null);
	const [over, setOver] = useState(null);
	function clear() {
		source.current = null;
		setOver(null);
	}
	useEffect(() => {
		if (!enabled) clear();
		window.addEventListener("dragend", clear);
		window.addEventListener("drop", clear);
		return () => {
			window.removeEventListener("dragend", clear);
			window.removeEventListener("drop", clear);
		};
	}, [enabled]);
	function canDrop(e, list) {
		return enabled && !list.hidden && !list.readonly && list.key &&
			source.current != null && e.dataTransfer.types.includes(type);
	}
	return {
		track(id) {
			if (!enabled || !data.library[id]?.remote) return;
			return {
				draggable: true,
				onDragStart(e) {
					if (e.target.closest(".queueGrip")) return;
					source.current = data.library[id].remote;
					e.dataTransfer.effectAllowed = "copy";
					e.dataTransfer.setData(type, "track");
					const cover = e.currentTarget.querySelector(".art");
					if (cover) e.dataTransfer.setDragImage(cover, 12, 12);
				},
			};
		},
		target(list) {
			return {
				"data-receiving": (enabled && over === list.key && !list.readonly) || undefined,
				onDragOver(e) {
					if (!canDrop(e, list)) return;
					e.preventDefault();
					e.dataTransfer.dropEffect = "copy";
					if (over !== list.key) setOver(list.key);
				},
				onDragLeave(e) {
					if (!e.currentTarget.contains(e.relatedTarget) && over === list.key)
						setOver(null);
				},
				onDrop(e) {
					if (!canDrop(e, list)) return;
					e.preventDefault();
					const [id] = data.toIds([source.current]);
					clear();
					if (id != null) add(list, id);
				},
			};
		},
	};
}
