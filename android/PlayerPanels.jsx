import { useEffect, useMemo, useRef, useState } from "react";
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
	ui,
	now,
	db,
	current,
	playAt,
	toggle,
	renderTrack,
}) {
	const [items, setItems] = useState(null);
	const index = now.queueIndex;
	useEffect(() => {
		let open = true;
		call("queueIds")
			.then((ids) => {
				if (open) setItems(ids.map((id) => db.library[db.toIds([id])[0]]));
			})
			.catch(() => {
				if (open) setItems(false);
			});
		return () => {
			open = false;
		};
	}, [call, db]);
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
				{items === null
					? ui.loadingMusic
					: items === false
						? ui.playFailed
						: ui.queueEmpty}
			</p>
		);
	return (
		<div className="queueLines">
			<TrackWindow count={rows.length} center={center}>
				{(start, end) => rows.slice(start, end).map(({ track, at }) => {
					const selected = at === index;
					return (
						<button
							key={at}
							aria-current={selected}
							className={"main" + (selected ? " active" : "")}
							onClick={() => (selected ? toggle() : playAt(at))}
						>
							{renderTrack(track)}
						</button>
					);
				})}
			</TrackWindow>
		</div>
	);
}
