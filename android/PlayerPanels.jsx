import { useEffect, useMemo, useRef, useState } from "react";
import { GripVertical, X } from "lucide-react";
import { TrackWindow } from "../src/TrackWindow";
import { normalizeLyrics } from "../desktop/lyrics.mjs";
import { activeLine } from "../src/lyrics.js";

export function LyricsPanel({ call, ui, now, seek, offline }) {
	const [lyrics, setLyrics] = useState();
	const [attempt, retry] = useState(0);
	const [follow, setFollow] = useState(true);
	const lines = useRef(null);
	useEffect(() => {
		if (offline) return;
		let active = true;
		setLyrics(undefined);
		call("lyrics", { id: now.id })
			.then((result) => {
				if (active) setLyrics(normalizeLyrics(result));
			})
			.catch(() => {
				if (active) setLyrics(false);
			});
		return () => {
			active = false;
		};
	}, [call, now.id, attempt, offline]);
	const current = lyrics?.synced ? activeLine(lyrics.lines, now.position) : -1;
	useEffect(() => {
		if (!follow || current < 0) return;
		const el = lines.current;
		const line = el?.children[current];
		if (line)
			el.scrollTo({
				top: line.offsetTop - (el.clientHeight - line.offsetHeight) / 2,
				behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
					? "instant"
					: "smooth",
			});
	}, [follow, current]);
	if (offline) return <p className="panelStatus">{ui.offlineError}</p>;
	if (lyrics === false)
		return (
			<div className="panelStatus">
				<p>{ui.lyricsError}</p>
				<button onClick={() => retry((n) => n + 1)}>{ui.retry}</button>
			</div>
		);
	if (!lyrics)
		return (
			<p className="panelStatus">
				{lyrics === undefined ? ui.loadingLyrics : ui.noLyrics}
			</p>
		);
	return (
		<>
			<div
				ref={lines}
				className="lyricLines"
				onTouchMove={() => setFollow(false)}
				onWheel={() => setFollow(false)}
			>
				{lyrics.lines.map((l, i) =>
					lyrics.synced && l.value ? (
						<button
							key={i}
							aria-current={current === i}
							onClick={() => {
								seek(l.start);
								setFollow(true);
							}}
						>
							{l.value}
						</button>
					) : (
						<div key={i}>{l.value || "\u00a0"}</div>
					),
				)}
			</div>
			{lyrics.synced && !follow && (
				<button className="followLyrics" onClick={() => setFollow(true)}>
					{ui.followLyrics}
				</button>
			)}
		</>
	);
}

export function QueuePanel({
	call,
	remote,
	ui,
	now,
	db,
	current,
	playAt,
	editQueue,
	toggle,
	renderTrack,
}) {
	const [snapshot, setSnapshot] = useState(null);
	const { items } = snapshot || {};
	const index = now.queueIndex;
	const loading = snapshot?.version !== now.queueVersion;
	const drag = useRef(null);
	const [target, setTarget] = useState(null);
	useEffect(() => {
		setTarget(null);
		return () => {
			cancelAnimationFrame(drag.current?.frame);
			drag.current = null;
		};
	}, [index, now.queueVersion]);
	function startDrag(event, from) {
		if (!event.isPrimary || event.button !== 0 || drag.current || loading) return;
		const root = event.currentTarget.closest(".queueLines");
		root.setPointerCapture(event.pointerId);
		const move = { pointer: event.pointerId, from, y: event.clientY, to: from };
		drag.current = move;
		function frame() {
			if (drag.current !== move) return;
			const { left, width, top, bottom } = root.getBoundingClientRect();
			const y = Math.max(top + 1, Math.min(move.y, bottom - 1));
			if (y < top + 24) root.scrollTop -= 7;
			else if (y > bottom - 24) root.scrollTop += 7;
			const row = document.elementFromPoint(left + width / 2, y)?.closest("[data-queue-at]");
			const at = row ? Number(row.dataset.queueAt) : from;
			move.to = at > index ? at : from;
			if (move.to !== move.last) {
				move.last = move.to;
				setTarget({ from, to: move.to });
			}
			move.frame = requestAnimationFrame(frame);
		}
		frame();
	}
	function endDrag(event) {
		const move = drag.current;
		if (move?.pointer !== event.pointerId) return;
		cancelAnimationFrame(move.frame);
		drag.current = null;
		setTarget(null);
		if (event.type === "pointerup" && move.from !== move.to)
			editQueue("move", move.from, move.to);
	}
	useEffect(() => {
		let open = true;
		(remote ? remote("queueIds", { version: now.queueVersion }).then((r) => r.ids) : call("queueIds"))
			.then((ids) => {
				if (open) setSnapshot({
					version: now.queueVersion,
					items: ids.map((id) => db.library[db.toIds([id])[0]]),
				});
			})
			.catch(() => {
				if (open) setSnapshot({ items: false, version: now.queueVersion });
			});
		return () => {
			open = false;
		};
	}, [call, db, now.queueVersion]);
	// Skip unavailable tracks without changing the native queue indices.
	const { rows, center } = useMemo(() => {
		const rows = [];
		let center = -1;
		if (!items) return { rows, center };
		items.forEach((item, at) => {
			const track = item ?? (at === index ? current : null);
			if (!track) return;
			if (at === index) center = rows.length;
			rows.push({ track, at });
		});
		return { rows, center };
	}, [items, index, current]);
	if (!rows.length)
		return (
			<p className="panelStatus">
				{items == null
					? ui.loadingMusic
					: items === false
						? ui.playFailed
						: ui.queueEmpty}
			</p>
		);
	return (
		<div className="queuePanel">
			{center >= 0 && rows.length > center + 1 && (
				<div className="row queueHeading">
					<strong>{ui.upNext} · {rows.length - center - 1}</strong>
					<button disabled={loading} onClick={() => editQueue("clear")}>{ui.clear}</button>
				</div>
			)}
			<div className="queueLines"
				onPointerMove={(e) => {
					if (drag.current?.pointer === e.pointerId) drag.current.y = e.clientY;
				}}
				onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={endDrag}
			>
				<TrackWindow count={rows.length} center={center}>
					{(start, end) => rows.slice(start, end).map(({ track, at }) => {
						const selected = at === index;
						return (
							<div key={at} className="queueItem" data-queue-at={at}
								data-dragging={target?.from === at || undefined}
								data-drop={target?.to === at && target.from !== at
									? target.from < at ? "below" : "above" : undefined}>
								<button
									aria-current={selected}
									disabled={loading}
									className={"main" + (selected ? " active" : "")}
									onClick={() => (selected ? toggle() : playAt(at))}
								>
									{renderTrack(track)}
								</button>
								{at > index && <>
									<button className="icon" disabled={loading} aria-label={ui.removeQueue + " · " + track.name}
										onClick={() => editQueue("remove", at)}>
										<X size={18} />
									</button>
									<button className="icon queueGrip" disabled={loading}
										aria-label={ui.moveTrack + " · " + track.name}
										onPointerDown={(e) => startDrag(e, at)}
										onKeyDown={(e) => {
											const to = e.key === "ArrowUp" ? at - 1 : e.key === "ArrowDown" ? at + 1 : at;
											if (to !== at && to > index && to < items.length) {
												e.preventDefault();
												editQueue("move", at, to);
											}
										}}>
										<GripVertical size={19} />
									</button>
								</>}
							</div>
						);
					})}
				</TrackWindow>
			</div>
		</div>
	);
}
