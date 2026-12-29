import { useEffect, useRef, useState } from "react";
import { saveOrder, restoreOrder } from "./queue";
import { listenState, recordProgress } from "./listening";

export function readSession(key, data) {
	try {
		return restoreOrder(
			JSON.parse(localStorage.getItem(key)),
			JSON.parse(localStorage.getItem(key + ".time")),
			data,
		);
	} catch {
		return null;
	}
}

export function useSessionQueue(
	key,
	playback,
	library,
	repeat,
	elapsed,
	remote,
	stats,
) {
	useEffect(() => {
		try {
			localStorage.setItem(
				key,
				JSON.stringify(saveOrder(playback, library, repeat)),
			);
		} catch {}
	}, [key, playback, library, repeat]);
	useEffect(() => {
		try {
			const { heard, submitted } = stats.current;
			localStorage.setItem(
				key + ".time",
				JSON.stringify({ remote, elapsed, heard, submitted }),
			);
		} catch {}
	}, [key, remote, elapsed, playback.index, playback.entries]);
}

export function useListening(saved, enabled, track, total, onCount, onFailure) {
	const stats = useRef(listenState(saved));
	function send(submit) {
		const state = stats.current;
		window.sawnic
			.reportPlay(track.remote, submit)
			.then(() => {
				if (submit) onCount(track.id);
			})
			.catch(() => {
				if (submit && state === stats.current) onFailure();
			});
	}
	function begin(audio) {
		const state = stats.current;
		state.last = audio.currentTime;
		if (enabled && !state.announced) {
			state.announced = true;
			send(false);
		}
	}
	function progress(audio) {
		if (!enabled || (audio.paused && !audio.ended) || !audio.currentSrc) return;
		if (!stats.current.announced) begin(audio);
		if (recordProgress(stats.current, audio, total)) send(true);
	}
	useEffect(() => {
		if (!enabled) stats.current.last = null;
	}, [enabled]);
	return {
		stats,
		begin,
		progress,
		reset() {
			stats.current = listenState();
		},
	};
}

export function useMediaKeys(track, playing, previousMode, actions) {
	const ref = useRef(actions);
	ref.current = actions;
	useEffect(() => {
		const stop = window.sawnic.transportAction((action) => {
			if (["play", "pause", "nexttrack", "previoustrack"].includes(action))
				ref.current[action]();
		});
		return () => {
			stop();
			window.sawnic.transportState(null);
		};
	}, []);
	useEffect(() => {
		window.sawnic.transportState(playing, previousMode);
	}, [playing, previousMode]);
	useEffect(() => {
		const media = navigator.mediaSession;
		if (!media) return;
		const keys = Object.keys(ref.current);
		for (const key of keys) {
			try {
				media.setActionHandler(key, (detail) => ref.current[key](detail));
			} catch {}
		}
		return () => {
			for (const key of keys)
				try {
					media.setActionHandler(key, null);
				} catch {}
			media.metadata = null;
			media.playbackState = "none";
		};
	}, []);
	useEffect(() => {
		if (navigator.mediaSession && window.MediaMetadata)
			navigator.mediaSession.metadata = new MediaMetadata({
				title: track.name,
				artist: track.artist,
				album: track.album,
			});
	}, [track]);
	useEffect(() => {
		if (navigator.mediaSession)
			navigator.mediaSession.playbackState = playing ? "playing" : "paused";
	}, [playing]);
}

export function useQueueDrag(playback, setPlayback, move) {
	const [drag, setDrag] = useState(null);
	function reorder(from, to) {
		setPlayback((q) => (q === playback ? move(q, from, to) : q));
		setDrag(null);
	}
	useEffect(() => setDrag(null), [playback]);
	return {
		row(i) {
			return {
				"data-drop":
					drag && drag.from !== i && drag.to === i
						? drag.from < i
							? "after"
							: "before"
						: undefined,
				onDragOver: (e) => {
					if (!drag) return;
					e.preventDefault();
					e.dataTransfer.dropEffect = "move";
					if (drag.to !== i) setDrag({ ...drag, to: i });
				},
				onDrop: (e) => {
					if (!drag) return;
					e.preventDefault();
					reorder(drag.from, i);
				},
			};
		},
		handle(i) {
			return {
				draggable: true,
				onDragStart: (e) => {
					e.dataTransfer.effectAllowed = "move";
					e.dataTransfer.setData("text/plain", String(i));
					setDrag({ from: i, to: i });
				},
				onDragEnd: () => setDrag(null),
				onKeyDown: (e) => {
					if (!["ArrowUp", "ArrowDown"].includes(e.key)) return;
					e.preventDefault();
					const to = i + (e.key === "ArrowUp" ? -1 : 1);
					if (to <= playback.index || to >= playback.entries.length) return;
					reorder(i, to);
					requestAnimationFrame(() =>
						document
							.querySelectorAll(".queueGrip")
							[to - playback.index - 1]?.focus(),
					);
				},
			};
		},
	};
}
