import { SettingsGroup } from "./SettingsGroup";
import { SelectField } from "./SelectField";
import { accents, palette, themes } from "./appearance.js";
import { useEffect, useMemo, useRef, useState, useLayoutEffect } from "react";
import {
	Sun,
	SunMoon,
	Palette,
	Moon,
	Eclipse,
	Sunset,
	Check,
	Search,
	ListFilter,
	CalendarDays,
	Clock3,
	ChartNoAxesColumn,
	Heart,
	Disc3,
	UserRound,
	Tags,
	ArrowUpNarrowWide,
	ArrowDownWideNarrow,
	Shuffle,
	MicVocal,
} from "lucide-react";
import { useLocale } from "./locale";
import { albumIndex, albumResults, albumOrders } from "./albums";
import { Credits } from "./Credits";
import { activeLine } from "./lyrics";

function preference(key, values, fallback) {
	try {
		const value = localStorage.getItem("sawn." + key);
		if (values.includes(value)) return value;
	} catch {}
	return fallback;
}
function save(key, value) {
	try {
		localStorage.setItem("sawn." + key, value);
	} catch {}
}
const themeIcons = { dark: Moon, light: Sun, oled: Eclipse, linen: Sunset };
function applyTheme(theme, color) {
	const root = document.documentElement;
	const selected = palette(theme, color);
	root.dataset.theme = selected.mode;
	root.dataset.palette = selected.name;
	root.style.setProperty("--accent", selected.color);
	root.style.setProperty("--active", selected.active);
}
const initialTheme = () => preference("theme", themes, "dark");
const initialColor = () => preference("accent", Object.keys(accents), "orange");
applyTheme(initialTheme(), initialColor());
export function Appearance() {
	const { ui } = useLocale();
	const [theme, setTheme] = useState(initialTheme);
	const [accent, setAccent] = useState(initialColor);
	useLayoutEffect(() => {
		applyTheme(theme, accent);
		save("theme", theme);
		save("accent", accent);
	}, [theme, accent]);
	return (
		<div className="appearance">
			<SettingsGroup title={ui.theme} icon={SunMoon}>
				<div role="group" aria-label={ui.theme} className="themes">
					{themes.map((t) => {
						const Icon = themeIcons[t];
						return (
							<button
								key={t}
								aria-pressed={t === theme}
								onClick={() => setTheme(t)}
							>
								<Icon size={16} />
								{ui[t]}
							</button>
						);
					})}
				</div>
			</SettingsGroup>
			<SettingsGroup title={ui.accent} icon={Palette}>
				<div className="swatches" role="group" aria-label={ui.accent}>
					{Object.entries(accents).map(([name, [color]]) => (
						<button
							key={name}
							title={ui[name]}
							aria-label={ui[name]}
							style={{ background: color }}
							aria-pressed={name === accent}
							onClick={() => setAccent(name)}
						>
							{name === accent && <Check size={18} />}
						</button>
					))}
				</div>
			</SettingsGroup>
		</div>
	);
}
const orderIcons = {
	new: ListFilter,
	recent: Clock3,
	top: ChartNoAxesColumn,
	fav: Heart,
	byName: Disc3,
	byArtist: UserRound,
	byGenre: Tags,
	releaseYear: CalendarDays,
	random: Shuffle,
};
export function useAlbumFilter(data, history, reset, enabled) {
	const { ui } = useLocale();
	const [filter, setFilter] = useState(() => ({
		order: preference("albums", albumOrders, "new"),
		genre: "",
		ascending: preference("year", ["up", "down"], "down") === "up",
		search: "",
		seed: 0,
	}));
	const index = useMemo(() => albumIndex(data), [data]);
	const random = useMemo(
		() =>
			filter.order === "random"
				? new Map(data.albums.map((id) => [id, Math.random()]))
				: null,
		[data, filter.order, filter.seed],
	);
	const ids = useMemo(
		() => (enabled ? albumResults(data, index, filter, history, random) : []),
		[data, index, filter, history, random, enabled],
	);
	function change(patch) {
		if (patch.order) save("albums", patch.order);
		if ("ascending" in patch) save("year", patch.ascending ? "up" : "down");
		setFilter((f) => ({ ...f, ...patch }));
		reset();
	}
	const OrderIcon = orderIcons[filter.order];
	const Direction = filter.ascending ? ArrowUpNarrowWide : ArrowDownWideNarrow;
	const controls = (
		<div className="albumFilters">
			<label>
				<OrderIcon size={17} aria-hidden="true" />
				<SelectField
					aria-label={ui.albumFilter}
					value={filter.order}
					onChange={(e) => change({ order: e.target.value })}
				>
					{albumOrders.map((id) => {
						const Icon = orderIcons[id];
						return (
							<option key={id} value={id}>
								<Icon size={16} aria-hidden="true" />
								<span>{ui[id]}</span>
							</option>
						);
					})}
				</SelectField>
			</label>
			{filter.order === "releaseYear" && (
				<label>
					<Direction size={17} aria-hidden="true" />
					<SelectField
						aria-label={ui.yearOrder}
						value={filter.ascending ? "up" : "down"}
						onChange={(e) => change({ ascending: e.target.value === "up" })}
					>
						<option value="down">{ui.newer}</option>
						<option value="up">{ui.older}</option>
					</SelectField>
				</label>
			)}
			{filter.order === "byGenre" && (
				<label>
					<Tags size={17} aria-hidden="true" />
					<SelectField
						aria-label={ui.genres}
						value={filter.genre}
						onChange={(e) => change({ genre: e.target.value })}
					>
						<button type="button">
							<selectedcontent />
						</button>
						<option value="">{ui.allGenres}</option>
						{index.genres.map((g) => (
							<option key={g} value={g} title={g}>
								<span>{g}</span>
							</option>
						))}
					</SelectField>
				</label>
			)}
			{filter.order === "random" && (
				<button
					className="icon"
					aria-label={ui.shuffle}
					onClick={() => change({ seed: filter.seed + 1 })}
				>
					<Shuffle size={18} />
				</button>
			)}
			<label>
				<Search size={16} />
				<input
					aria-label={ui.searchAlbums}
					type="search"
					value={filter.search}
					placeholder={ui.searchAlbums}
					onChange={(e) => change({ search: e.target.value })}
				/>
			</label>
		</div>
	);
	return { ids, controls };
}
export function Lyrics({ track, elapsed, jump, openArtist, title }) {
	const { ui } = useLocale();
	const [state, setState] = useState({ loading: true });
	const [retry, setRetry] = useState(0);
	const [follow, setFollow] = useState(true);
	const box = useRef(null);
	useEffect(() => {
		let active = true;
		setState({ loading: true });
		window.sawnic
			.lyrics(track.remote, track.artist, track.name)
			.then((lyrics) => {
				if (active) setState({ lyrics });
			})
			.catch(() => {
				if (active) setState({ error: true });
			});
		return () => {
			active = false;
		};
	}, [track.remote, retry]);
	const { lyrics } = state;
	const current = lyrics?.synced
		? activeLine(lyrics.lines, elapsed * 1000)
		: -1;
	useEffect(() => {
		if (!follow || current < 0) return;
		const el = box.current?.children[current];
		if (el)
			el.scrollIntoView({
				block: "center",
				behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
					? "instant"
					: "smooth",
			});
	}, [current, follow]);
	return (
		<div className="lyrics">
			<div className="lyricInfo">
				<MicVocal size={20} />
				<div className="meta">
					{title}
					<small>
						<Credits track={track} open={openArtist} />
					</small>
				</div>
			</div>
			{state.loading ? (
				<p>{ui.loadingLyrics}</p>
			) : state.error ? (
				<>
					<p>{ui.lyricsError}</p>
					<button className="primary" onClick={() => setRetry(retry + 1)}>
						{ui.retry}
					</button>
				</>
			) : !lyrics ? (
				<p>{ui.noLyrics}</p>
			) : (
				<>
					<div
						className={"lines " + (lyrics.synced ? "timed" : "")}
						ref={box}
						onWheel={() => setFollow(false)}
						onTouchMove={() => setFollow(false)}
					>
						{lyrics.lines.map((l, i) =>
							lyrics.synced ? (
								<button
									key={i}
									aria-current={current === i}
									onClick={() => {
										jump(l.start / 1000);
										setFollow(true);
									}}
								>
									{l.value || "♪"}
								</button>
							) : (
								<div key={i}>{l.value || " "}</div>
							),
						)}
					</div>
					{lyrics.synced && !follow && (
						<button className="primary follow" onClick={() => setFollow(true)}>
							{ui.followLyrics}
						</button>
					)}
				</>
			)}
		</div>
	);
}
