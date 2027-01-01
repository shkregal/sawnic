import { useEffect, useRef, useState } from "react";
import {
	ArrowUpRight,
	AudioLines,
	ChartNoAxesColumnIncreasing,
	ChevronLeft,
	ChevronRight,
	Pause,
	Play,
	RefreshCw,
	Repeat2,
	Shuffle,
	Sparkles,
} from "lucide-react";
import { Credits } from "./Credits";
import { MixArtwork, WeeklyLeaders } from "./MixArtwork";
import { prepareMix } from "./mixRefresh";
import { useLocale } from "./locale";

const mixIcons = {
	discover: AudioLines,
	yourMix: Shuffle,
	weeklyTop: ChartNoAxesColumnIncreasing,
	onRepeat: Repeat2,
	fresh: Sparkles,
};

// Decode the actual incoming images. Reusing these DOM nodes after the
// swap avoids a second fetch for uncached artwork on the cover protocol.
function useRefresh(mix, library, refresh, commit) {
	const [deck, setDeck] = useState(0);
	const [swap, setSwap] = useState(null);
	const incoming = useRef(null);
	const loading = swap?.from === mix && swap.library === library;
	const revealing = swap?.to === mix && swap.library === library;
	function start() {
		if (swap) return;
		setSwap({ from: mix, library, commit, request: refresh() });
	}
	useEffect(() => {
		if (!swap) return;
		if (!loading && !revealing) {
			// The user changed slides or the server replaced this mix.
			setSwap(null);
			return;
		}
		if (swap.request) {
			let cancelled = false;
			const { request, ...rest } = swap;
			request.then(
				(to) => {
					if (!cancelled)
						setSwap(to ? { ...rest, to: { ...to, refreshed: true } } : null);
				},
				() => {
					if (!cancelled) setSwap(null);
				},
			);
			return () => {
				cancelled = true;
			};
		}
		if (revealing) {
			let cancelled = false;
			const motion = incoming.current.getAnimations({ subtree: true });
			Promise.allSettled(motion.map((a) => a.finished)).then(() => {
				if (cancelled) return;
				setDeck((key) => 1 - key);
				setSwap(null);
			});
			return () => {
				cancelled = true;
			};
		}
		const cards = [...incoming.current.children];
		return prepareMix(
			swap.to,
			(slot, i) => {
				const track = swap.library[swap.to.ids[slot]];
				// Tracks with no art ID use the built-in music glyph.
				if (!track.art) return true;
				const image = cards[i].querySelector("img");
				return image ? image.decode().then(() => true) : false;
			},
			(next) => {
				setSwap(next ? { ...swap, to: next } : null);
				swap.commit(next);
			},
		);
	}, [swap, loading, revealing]);
	const layers = [
		{
			mix: revealing ? swap.from : mix,
			key: deck,
			state: revealing ? "leaving" : "",
		},
	];
	if ((loading || revealing) && swap.to)
		layers.push({
			mix: swap.to,
			key: 1 - deck,
			state: loading ? "pending" : "entering",
			ref: incoming,
		});
	return { start, busy: !!swap, layers };
}

export function MixBanner({
	mix,
	mixes,
	select,
	library,
	Cover,
	open,
	openArtist,
	refresh,
	commit,
	playing,
	toggle,
	play,
}) {
	const locale = useLocale();
	const { ui, format } = locale;
	const Icon = mixIcons[mix.nameKey];
	const [preview, setPreview] = useState(null);
	const { start, busy, layers } = useRefresh(mix, library, refresh, commit);
	const previous = layers[0].mix;
	const drag = useRef(null);
	const suppressClick = useRef(false);
	const track = preview?.mix === mix ? library[mix.ids[preview.slot]] : null;
	const position = mixes.indexOf(mix);
	const Action = playing ? Pause : Play;
	function turn(delta) {
		setPreview(null);
		select(mixes[(position + delta + mixes.length) % mixes.length].kind);
	}
	function down(e) {
		if (e.button !== 0 || !e.isPrimary) return;
		drag.current = { pointer: e.pointerId, x: e.clientX, y: e.clientY };
		suppressClick.current = false;
	}
	function move(e) {
		const start = drag.current;
		if (start && e.buttons === 0) return end(e);
		if (start?.pointer !== e.pointerId) return;
		const dx = e.clientX - start.x;
		if (Math.hypot(dx, e.clientY - start.y) < 8 && !suppressClick.current)
			return;
		if (!suppressClick.current) {
			e.currentTarget.setPointerCapture(e.pointerId);
			setPreview(null);
			suppressClick.current = true;
		}
		e.currentTarget.style.setProperty(
			"--pull",
			Math.max(-28, Math.min(28, dx * 0.25)) + "px",
		);
	}
	function end(e) {
		const start = drag.current;
		if (start?.pointer !== e.pointerId) return;
		e.currentTarget.style.removeProperty("--pull");
		drag.current = null;
		const dx = e.clientX - start.x;
		if (
			e.type === "pointerup" &&
			Math.abs(dx) > Math.max(42, Math.abs(e.clientY - start.y))
		) {
			suppressClick.current = true;
			turn(dx < 0 ? 1 : -1);
		}
	}
	return (
		<div
			className="hero"
			data-mix={mix.nameKey}
			style={mix.palette}
			onPointerDown={down}
			onPointerMove={move}
			onPointerUp={end}
			onPointerCancel={end}
			onPointerLeave={(e) => {
				if (!e.currentTarget.querySelector(":focus-visible")) setPreview(null);
			}}
			onBlur={(e) => {
				if (!e.currentTarget.contains(e.relatedTarget)) setPreview(null);
			}}
			onLostPointerCapture={end}
			onDragStart={(e) => e.preventDefault()}
			onClick={(e) => {
				if (!e.target.closest("button")) open();
			}}
			onClickCapture={(e) => {
				if (suppressClick.current && e.detail) {
					e.preventDefault();
					e.stopPropagation();
				}
			}}
		>
			<MixArtwork name={mix.nameKey} />
			<div className="copy">
				<h1>
					<button onClick={open}><Icon aria-hidden="true" />{ui[mix.nameKey]}</button>
				</h1>
				<p className="mixDescription">
					<span className={track ? "hiddenCopy" : ""}>{ui[mix.descKey]}</span>
					{track && (
						<span className="previewTrack">
							<b>{track.name}</b> · <Credits track={track} open={openArtist} />
						</span>
					)}
				</p>
				<div className="actions row">
					<button className="primary" onClick={toggle}>
						<Action size={18} fill="currentColor" />
						{playing ? ui.pause : ui.play}
					</button>
					{mix.counts ? (
						<button className="icon glass" title={ui.charts} aria-label={ui.charts} onClick={open}>
							<ArrowUpRight size={18} />
						</button>
					) : (
						<button className="icon glass" title={ui.shuffleMix}
							aria-label={ui.shuffleMix} onClick={() => play(null)}>
							<Shuffle size={18} />
						</button>
					)}
					{mix.kind < 2 && (
						<button
							className="icon glass"
							title={ui.refreshMix}
							aria-label={ui.refreshMix}
							onClick={start}
							aria-busy={busy}
							aria-disabled={busy}
						>
							<RefreshCw size={18} />
						</button>
					)}
				</div>
			</div>
			{mix.counts ? (
				<WeeklyLeaders mix={mix} tracks={library} locale={locale}
					cover={(t) => <Cover n={t.art} loading="eager" />}
					play={play} openArtist={openArtist} />
			) : (
				<div className="visual" key={mix.kind}>
					{layers.map(({ mix: layer, key, state, ref }) => (
						<div
							className={"bundle " + state}
							key={key}
							ref={ref}
							data-count={layer.slots.length}
							inert={layer === mix ? undefined : ""}
						>
							{layer.slots.map((slot, i) => {
								const t = library[layer.ids[slot]];
								const unchanged =
									state === "entering" &&
									layer.slots.length === previous.slots.length &&
									t.art === library[previous.ids[previous.slots[i]]].art;
								const focus = () => setPreview({ mix, slot });
								return (
									<button
										type="button"
										className={
											"record r" + [1, 0, 2][i] + (unchanged ? " stationary" : "")
										}
										key={slot}
										aria-label={format("playItem", {
											name: t.name + " · " + t.artist,
										})}
										onPointerEnter={(e) => {
											if (e.pointerType === "mouse" && !drag.current) focus();
										}}
										onFocus={(e) => {
											if (e.currentTarget.matches(":focus-visible")) focus();
										}}
										onClick={() => play(slot)}
									>
										<Cover n={t.art} loading="eager" />
										<span className="previewPlay">
											<Play size={22} fill="currentColor" />
										</span>
									</button>
								);
							})}
						</div>
					))}
				</div>
			)}
			{mixes.length > 1 && (
				<>
					<div className="dots">
						{mixes.map((m) => (
							<button
								key={m.kind}
								className={m === mix ? "chosen" : ""}
								aria-current={m === mix}
								aria-label={ui[m.nameKey]}
								onClick={() => select(m.kind)}
							/>
						))}
					</div>
					<div className="navmix row">
						<button
							className="icon dark"
							aria-label={ui.previousMix}
							onClick={() => turn(-1)}
						>
							<ChevronLeft size={18} />
						</button>
						<button
							className="icon dark"
							aria-label={ui.nextMix}
							onClick={() => turn(1)}
						>
							<ChevronRight size={18} />
						</button>
					</div>
				</>
			)}
		</div>
	);
}
