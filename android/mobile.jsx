import { playlistItems } from "../src/browse.js";
import { SelectField } from "../src/SelectField";
import { TrackWindow } from "../src/TrackWindow";
import { trackBatch } from "../src/trackRange.js";
import { qualityLabel } from "../src/quality";
import { ChartPeriods, ChartStatus, PlayCount, useTopChart } from "../src/Charts";
import { MixArtwork, WeeklyLeaders } from "../src/MixArtwork";
import { AlbumLink, Credits, SongTarget } from "../src/Credits";
import { ArtistImages, ArtistPortrait } from "../src/Artist";
import { DeletePlaylistDialog, PlaylistDialog, PlaylistName } from "../src/PlaylistDialog";
import { FavoriteTracks, PlayIndicator } from "../src/FavoriteTracks";
import { usePlayerSwipe } from "./usePlayerSwipe";
import { Storage } from "../src/Storage";
import { PlaylistToast, usePlaylistDeletion } from "../src/PlaylistToast";
import { useMobileUpdate, UpdateNotice, mobileRelease } from "./Updates";
import { shouldRestartTrack } from "../src/playback.js";
import { Transition } from "../src/Transition";
import { palette } from "../src/appearance.js";
import { Settings as MobileSettings, SpeedPanel } from "./Settings";
import { LyricsPanel, QueuePanel } from "./PlayerPanels";
import { Remote, deviceName, useConnectedPlayer } from "./Remote";
import { Collection } from "./Collection";
import { DownloadedIcon } from "../src/DownloadButton";
import { useDownloads, offlineLibrary } from "../src/useDownloads";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
	MonitorSmartphone,
	Cast,
	MicVocal,
	Shuffle,
	Repeat,
	Repeat1,
	EllipsisVertical,
	ArrowLeft,
	House,
	Search,
	Library,
	ChartColumnIncreasing,
	Download,
	ChevronLeft,
	ChevronRight,
	ChevronDown,
	Settings,
	Play,
	Pause,
	SkipBack,
	SkipForward,
	Heart,
	Ellipsis,
	Disc3,
	Radio,
	RefreshCw,
	AudioLines,
	History,
	Users,
	Music2,
	LogOut,
	Pencil,
	Trash2,
	Gauge,
	Moon,
	LoaderCircle,
	ListMusic,
	ListPlus,
	ListMinus,
	ListEnd,
	Link2,
	Tags,
	Plus,
	X,
} from "lucide-react";
import { moreAlbums, duration, playingTrack, refreshPages } from "./albums.js";
import { RecentSwitch } from "../src/RecentSwitch";
import {
	catalog,
	homeMixes,
	withWeeklyChart,
	makeMix,
	recentAlbums,
	recentTracks,
} from "../src/library.js";
import { useDiscover } from "../src/useDiscover";
import { withDiscover } from "../src/discover";
import { recommend } from "../src/radio.js";
import { createLocale } from "../src/i18n.js";

let seq = 0;
const pending = new Map();
window.receive = (n, error, value) => {
	const job = pending.get(n);
	pending.delete(n);
	if (job) error ? job.reject(error) : job.resolve(value);
};
function call(action, args = {}) {
	return new Promise((resolve, reject) => {
		pending.set(++seq, { resolve, reject });
		window.Device.send(seq, action, JSON.stringify(args));
	});
}
const ping = () => call("ping");
const recentSkips = async (db) => db.toIds(await call("skipped").catch(() => []));
const loadChart = (ids, period) => call("charts", { ids, period });
const loadArtistImages = () => call("artistImages");
const stamp = (ms) =>
	Math.floor(ms / 60000) +
	":" +
	String(Math.floor(ms / 1000) % 60).padStart(2, "0");
const words = {
	en: {
		noEq: "This audio output does not support equalization.",
		outputs: {
			output: "Audio output",
			phone: "This phone",
			headphones: "Headphones",
			bluetooth: "Bluetooth",
			external: "External device",
			automatic: "Automatic",
			failed: "Couldn’t switch audio output",
		},
		wifi: "Wi-Fi",
		cell: "Mobile data",
		quality: "Streaming quality",
		original: "Original",
		hint: "Applies when the next stream starts. Downloads use up to 320 kbps.",
		offline: "Offline",
		refresh: "Refresh library",
		clear: "Clear cache and restart",
		more: "More",
		downloadTrack: "Download this track",
		album: "Album",
		moreBy: "More by",
		artist: "Go to artist",
	},
	ru: {
		noEq: "Эквалайзер недоступен для этого аудиовыхода.",
		wifi: "Wi-Fi",
		outputs: {
			output: "Куда выводить звук",
			phone: "Этот телефон",
			headphones: "Наушники",
			bluetooth: "Bluetooth",
			external: "Внешнее устройство",
			automatic: "Автоматически",
			failed: "Не удалось переключить звук",
		},
		cell: "Мобильная сеть",
		quality: "Качество звука",
		original: "Оригинал",
		hint: "Применяется со следующего трека. Для загрузок — до 320 кбит/с.",
		offline: "Без сети",
		refresh: "Обновить библиотеку",
		clear: "Очистить кэш и перезапустить",
		more: "Ещё",
		downloadTrack: "Скачать этот трек",
		album: "Альбом",
		moreBy: "Ещё от",
		artist: "Перейти к исполнителю",
	},
};
function Cover({ t }) {
	const [failed, setFailed] = useState(null);
	return (
		<span className="art">
			<Disc3 />
			{t?.cover && failed !== t.cover && (
				<img
					loading="lazy"
					src={"/cover?id=" + encodeURIComponent(t.cover)}
					onError={() => setFailed(t.cover)}
					alt=""
				/>
			)}
		</span>
	);
}
function Brand() {
	return (
		<svg className="brand" role="img" aria-label="Sawnic">
			<use href="#sawnic-disc" />
		</svg>
	);
}
// Measure the actual snap distance, including the gap and fractional widths.
function slideStep(rail) {
	const [first, second] = rail.children;
	return second
		? second.getBoundingClientRect().left - first.getBoundingClientRect().left
		: 0;
}
function MixCarousel({
	mixes,
	selectedMix,
	refreshMix,
	refreshing,
	now,
	toggle,
	locale,
	openArtist,
	openWeek,
	tracks,
	play,
	open,
	settings,
	offline,
}) {
	const { ui } = locale;
	const [active, setActive] = useState(0);
	const rail = useRef(null);
	const count = mixes.length;
	// The extra slides let native scroll snapping run past either end.
	const slides = count > 1 ? [mixes[count - 1], ...mixes, mixes[0]] : mixes;
	useLayoutEffect(() => {
		// Home is remounted after Back. A sync can reorder the available mixes.
		const index = Math.max(
			0,
			mixes.findIndex((mix) => mix.kind === selectedMix.current),
		);
		rail.current.scrollLeft =
			count > 1 ? (index + 1) * slideStep(rail.current) : 0;
		setActive(index);
	}, [mixes, selectedMix]);
	function onScroll({ currentTarget: el }) {
		const width = slideStep(el);
		if (!width || count < 2) return;
		const x = el.scrollLeft;
		const index = (Math.round(x / width) - 1 + count) % count;
		selectedMix.current = mixes[index].kind;
		setActive(index);
		if (x <= 0.5 || x >= el.scrollWidth - el.clientWidth - 0.5) {
			el.scrollLeft = (index + 1) * width;
		}
	}
	return (
		<div className="mixCarousel">
			<div ref={rail} className="mixRail" onScroll={onScroll}>
				{slides.map((mix, slot) => {
					const copy = count > 1 && (slot === 0 || slot === slides.length - 1);
					const title = ui[mix.nameKey];
					const current = now.mixKind === mix.kind && mix.ids.some((id) => tracks[id].remote === now.id);
					const playing = current && now.playing;
					const Action = playing ? Pause : Play;
					const view = () => {
						selectedMix.current = mix.kind;
						if (mix.counts) return openWeek();
						open("group", {
							title,
							ids: mix.ids,
							kind: "mix",
							groupId: mix.kind,
						});
					};
					return (
						<div
							className="hero"
							data-mix={mix.nameKey}
							data-active={mix === mixes[active] || undefined}
							key={copy ? "copy" + slot : mix.kind}
							inert={copy ? "" : undefined}
							aria-hidden={copy || undefined}
							style={mix.palette}
							onClick={(e) => {
								if (!e.target.closest("button")) view();
							}}
						>
							<MixArtwork name={mix.nameKey} mobile />
							<div className="mixCopy">
								<h1>
									<button onClick={view}>{title}</button>
								</h1>
								{!mix.counts && <small>{ui[mix.nameKey + "Short"]}</small>}
								<div className="mixActions">
									<button
										className="primary"
										aria-label={playing ? ui.pause : ui.play}
										onClick={() =>
											current ? toggle() : play(mix.ids, 0, mix.kind)
										}
									>
										<Action size={17} fill="currentColor" />
										{!mix.counts && (playing ? ui.pause : ui.play)}
									</button>
									{mix.kind < 2 && (
										<button
											className="icon"
											aria-label={ui.refreshMix}
											disabled={refreshing !== null}
											onClick={() => refreshMix(mix)}
										>
											<RefreshCw size={17} className={refreshing === mix.kind ? "spin" : ""} />
										</button>
									)}
								</div>
							</div>
							{mix.counts ? (
								<WeeklyLeaders mix={mix} tracks={tracks} limit={1} locale={locale}
									cover={(t) => <Cover t={t} />} openArtist={openArtist}
									play={(slot) => play(mix.ids, slot, mix.kind)} />
							) : (
								<div className="collage" key={mix.slots.map((slot) => mix.ids[slot]).join("-")}>
									{mix.slots.map((slot) => {
										const t = tracks[mix.ids[slot]];
										return (
											<button
												key={slot}
												aria-label={ui.play + " · " + t.name + " · " + t.artist}
												onClick={() => play(mix.ids, slot, mix.kind)}
											>
												<Cover t={t} />
											</button>
										);
									})}
								</div>
							)}
						</div>
					);
				})}
			</div>
			{settings}
			{offline && <span className="offlineBadge">{offline}</span>}
			{mixes.length > 1 && (
				<div className="mixDots">
					{mixes.map((m, i) => (
						<button
							key={m.kind}
							aria-label={ui[m.nameKey]}
							aria-current={i === active}
							onClick={() =>
								rail.current.scrollTo({
									left: (i + 1) * slideStep(rail.current),
									behavior: window.matchMedia(
										"(prefers-reduced-motion: reduce)",
									).matches
										? "instant"
										: "smooth",
								})
							}
						/>
					))}
				</div>
			)}
		</div>
	);
}
const checkLatest = () => mobileRelease(call);
function App() {
	const [lang, setLang] = useState(
		localStorage.getItem("language") === "ru" ? "ru" : "en",
	);
	const locale = useMemo(() => createLocale(lang), [lang]);
	const { ui, quantity, number, format } = locale;
	const w = words[lang];
	const [busy, setBusy] = useState(true),
		[error, setError] = useState(""),
		[account, setAccount] = useState(null);
	const [trail, setTrail] = useState([{ key: "home" }]),
		[sorting, setSorting] = useState(false),
		[limit, setLimit] = useState(trackBatch);
	const [remoteOpen, setRemoteOpen] = useState(false);
	const [localNow, setNow] = useState({}),
		[expanded, expand] = useState(false),
		[panel, setPanel] = useState(null),
		[menu, setMenu] = useState(null),
		[renaming, setRenaming] = useState(false),
		[draft, setDraft] = useState(null);
	function minimize() {
		setPanel(null);
		expand(false);
	}
	const full = usePlayerSwipe(expanded, minimize);
	const [likes, setLikes] = useState([]);
	const [history, setHistory] = useState([]);
	const [likedAlbums, setLikedAlbums] = useState(new Set());
	const [message, setMessage] = useState(""),
		toast = useRef(),
		scroll = useRef();
	const connected = useConnectedPlayer(call, localNow, notify, ui);
	const { now, selected } = connected;
	const activePlayer = useRef(connected);
	activePlayer.current = connected;
	const db = account?.db;
	const charts = useTopChart(account?.offline ? null : loadChart, db);
	const { chart } = charts;
	const updates = useMobileUpdate(checkLatest, call, locale);
	const revision = useRef(0),
		listRevision = useRef(0),
		session = useRef(0),
		syncing = useRef(false);
	const options = account?.options;
	useLayoutEffect(() => {
		const root = document.documentElement;
		const selected = palette(options?.theme, options?.accent);
		root.classList.toggle("compact", !!options?.compact);
		if (root.dataset.palette !== selected.name) {
			root.dataset.theme = selected.mode;
			root.dataset.palette = selected.name;
			window.Device.setSystemBars(
				getComputedStyle(root).getPropertyValue("--base").trim(),
				selected.mode === "light",
			);
		}
		root.style.setProperty("--accent", selected.active);
		root.style.setProperty("--color", selected.color);
	}, [options]);
	function settings(patch) {
		const next = { ...options, ...patch };
		setAccount((prev) => ({ ...prev, options: next }));
		call("options", next).catch(() => notify(ui.storageError));
	}
	async function refreshLibrary(force = false) {
		if (!account || syncing.current) return;
		const token = session.current,
			rev = revision.current,
			listsAtStart = listRevision.current;
		syncing.current = true;
		try {
			const data = await call("sync", { force });
			if (!data || token !== session.current) return;
			const next = catalog(data, db);
			if (rev === revision.current) {
				setLikes(next.favs);
				setLikedAlbums(next.starredAlbums);
			}
			setAccount((prev) => ({
				...prev,
				db: next,
				playlists: listsAtStart === listRevision.current
					? data.playlists
					: prev.playlists,
				offline: false,
				cached: false,
			}));
			setTrail((prev) => refreshPages(prev, next));
			setMenu((prev) =>
				prev?.remote && !prev.timer && !next.toIds([prev.remote]).length
					? null
					: prev,
			);
		} catch (e) {
			if (token !== session.current) return;
			if (e !== "login" && !account.offline)
				setAccount((prev) => ({ ...prev, offline: true }));
			if (force || e === "login")
				notify(e === "login" ? ui.loginError : ui.syncError);
		} finally {
			if (token === session.current) syncing.current = false;
		}
	}
	const refreshRef = useRef();
	refreshRef.current = refreshLibrary;
	useEffect(() => {
		if (!account) return;
		const refresh = () => {
			if (!document.hidden) refreshRef.current();
		};
		if (account.cached) refresh();
		const interval = setInterval(refresh, 5 * 60 * 1000);
		window.addEventListener("online", refresh);
		document.addEventListener("visibilitychange", refresh);
		return () => {
			clearInterval(interval);
			window.removeEventListener("online", refresh);
			document.removeEventListener("visibilitychange", refresh);
		};
	}, [account?.user, account?.server]);
	const selectedMix = useRef(null);
	const [refreshing, setRefreshing] = useState(null);

	const activeDb = useRef();
	activeDb.current = db;
	const radioRequest = useRef(0);
	const [radioBusy, setRadioBusy] = useState(false);
	useEffect(() => {
		setRefreshing(null);
	}, [db]);
	const favoritePage = useRef(0);
	const localMixes = useMemo(() => (db ? homeMixes(db) : []), [db]);
	const tracks = db?.library;
	const showRecentAlbums = !!account?.showRecentAlbums;
	function setShowRecentAlbums(albums) {
		if (showRecentAlbums === albums) return;
		setAccount((prev) => ({ ...prev, showRecentAlbums: albums }));
		call("recentView", { albums }).catch(() => notify(ui.storageError));
	}
	const recentSongs = useMemo(
		() => (db ? recentTracks(db, history) : []),
		[db, history],
	);
	const discovery = useDiscover(
		db,
		(id) => call("discover", { id }),
		likes,
		recentSongs,
		JSON.stringify([account?.server, account?.user]),
		localMixes,
	);
	const mixes = useMemo(
		() => withWeeklyChart(db, withDiscover(
			localMixes,
			discovery.mix, discovery.personal,
		), charts.weekly),
		[localMixes, discovery.mix, discovery.personal, db, charts.weekly],
	);
	async function refreshMix(mix) {
		setRefreshing(mix.kind);
		try {
			const suggested = mix.kind < 2 && !account.offline && navigator.onLine
				? await discovery.refresh(mix.kind, {
					skipped: await recentSkips(db),
					exclude: mix.ids.slice(0, Math.min(3, Math.floor(db.ids.length / 4))),
				})
				: null;
			if (activeDb.current !== db) return;
			const next = suggested || (!mix.serverMix && makeMix(db, mix.kind, likes, recentSongs, discovery.settings(mix.kind)));
			if (!next) return notify(ui.noMix);
			// Give the new artwork a head start without blocking on an offline cover.
			await Promise.race([
				Promise.all(next.slots.map((slot) => {
					const cover = tracks[next.ids[slot]].cover;
					if (!cover) return;
					const image = new Image();
					image.src = "/cover?id=" + encodeURIComponent(cover);
					return image.decode().catch(() => {});
				})),
				new Promise((done) => setTimeout(done, 900)),
			]);
			if (activeDb.current !== db) return;
			discovery.commit(next);
			notify(ui.mixUpdated);
		} catch {
			if (activeDb.current === db) notify(ui.noMix);
		} finally {
			if (activeDb.current === db) setRefreshing(null);
		}
	}
	const recent = useMemo(
		() => (db ? recentAlbums(db, history) : []),
		[db, history],
	);
	useEffect(() => {
		if (!account || selected || !now.playing || !now.ready) return;
		let active = true;
		call("history")
			.then((ids) => {
				if (active) setHistory(ids);
			})
			.catch(() => {});
		return () => {
			active = false;
		};
	}, [account, selected, now.playing, now.ready, now.id]);
	const [canDownload, setCanDownload] = useState(false);
	useEffect(() => {
		setCanDownload(false);
		if (!account) return;
		let active = true;
		window.refreshDownloads = async () => {
			const allowed = await call("downloadNetwork").catch(() => false);
			if (active) setCanDownload(allowed);
			return active && allowed;
		};
		window.refreshDownloads();
		return () => {
			active = false;
			delete window.refreshDownloads;
		};
	}, [account?.user, account?.server, options?.mobileDownloads]);
	const files = useDownloads(account, tracks, likes, ui, notify, {
		blocked: !canDownload,
		playlists: db?.initialLists,
		toIds: db?.toIds,
		fetchPlaylist: (id) => call("playlist", { id }),
		onPlaylist: (list, items) => {
			setTrail((pages) => pages.map((p) => p.listKey === list.key
				? { ...p, title: list.title, ...playlistItems(db, items), entries: items, readonly: list.readonly }
				: p));
		},
		mobileDownloads: options?.mobileDownloads,
		background: (batch) => call("download", batch),
		bytes: () => call("downloadBytes"),
		offline: account?.offline,
	});
	const { saved, jobs } = files;
	const deletion = usePlaylistDeletion({
		session: session.current,
		submit: (change) => call("playlistChange", change),
		notify,
		ui,
		onDeleted(key) {
			listRevision.current++;
			files.forgetPlaylist(key);
			setAccount((prev) => ({
				...prev,
				playlists: prev.playlists.filter((l) => l.key !== key),
			}));
		},
	});
	// Sync can fail before the download index is ready. Derive the offline
	// lists from the current index, including any later removals.
	const playlists = useMemo(() => {
		const lists = account?.offline
			? offlineLibrary(account, {
					offline: true,
					tracks: Array.from(saved, (remote) => ({ remote })),
				}).playlists
			: account?.playlists || [];
		return lists.filter((list) => !deletion.hidden.has(list.key));
	}, [account, saved, deletion.hidden]);
	const current = useMemo(
		() => playingTrack(db, now.id, now.retained),
		[db, now.id, now.retained],
	);
	const page = trail.at(-1),
		key = page.key;
	function language(v) {
		setLang(v);
		localStorage.setItem("language", v);
	}
	function notify(s) {
		clearTimeout(toast.current);
		setMessage(s);
		toast.current = setTimeout(() => setMessage(""), 2300);
	}
	function reset() {
		radioRequest.current++;
		setRadioBusy(false);
		document.activeElement?.blur();
		setRenaming(false);
		setSorting(false);
		setLimit(trackBatch);
		if (scroll.current) scroll.current.scrollTop = 0;
		setMenu(null);
		setPanel(null);
		expand(false);
	}
	function go(key, details = {}, root = false) {
		reset();
		setTrail((old) => [...(root ? [] : old), { key, ...details }]);
	}
	function back() {
		const historyDialog = document.querySelector(".historyDialog[open], .mixDialog[open]");
		if (historyDialog) {
			if (historyDialog.querySelector(".tuneApply:disabled")) return true;
			historyDialog.close();
			return true;
		}
		if (remoteOpen) {
			setRemoteOpen(false);
			return true;
		}
		const downloadDialog = document.querySelector(".downloadDialog[open]");
		if (downloadDialog) {
			downloadDialog.close();
			return true;
		}
		if (draft || menu?.playlistAction) {
			document.querySelector(".playlistDialog, .playlistActionDialog")
				?.dispatchEvent(new Event("cancel", { cancelable: true }));
			return true;
		}
		if (renaming) {
			setRenaming(false);
			return true;
		}
		if (sorting) {
			setSorting(false);
			return true;
		}
		if (updates.visible && !expanded && !menu && key !== "settings") {
			if (!updates.downloading) updates.later();
			return true;
		}
		if (menu?.timer) setMenu(current?.removed ? null : current);
		else if (menu) setMenu(null);
		else if (expanded && panel) setPanel(null);
		else if (expanded) expand(false);
		else if (trail.length > 1) {
			reset();
			setTrail((t) => t.slice(0, -1));
		} else if (key !== "home") go("home", {}, true);
		else return false;
		return true;
	}
	window.goBack = back;
	window.updatePlayer = (state) =>
		setNow((old) =>
			old.id === state.id &&
			!!old.retained === !!state.retained &&
			old.shuffle === state.shuffle &&
			old.repeat === state.repeat &&
			old.queueIndex === state.queueIndex &&
			old.occurrence === state.occurrence &&
			old.mixKind === state.mixKind &&
			old.radio === state.radio &&
			old.queueVersion === state.queueVersion &&
			old.position === state.position &&
			old.playing === state.playing &&
			old.speed === state.speed &&
			old.preserve === state.preserve &&
			old.eqFailed === state.eqFailed &&
			old.timer === state.timer &&
			old.endTimer === state.endTimer &&
			old.ready === state.ready &&
			old.audio?.bitRate === state.audio?.bitRate &&
			old.audio?.mime === state.audio?.mime &&
			old.audio?.limit === state.audio?.limit &&
			old.audio?.bytes === state.audio?.bytes &&
			old.output === state.output &&
			old.deviceName === state.deviceName &&
			old.error === state.error
				? old
				: state,
		);
	async function login(form) {
		setBusy(true);
		setError("");
		try {
			const data = await call(form ? "login" : "restore", form);
			if (data) {
				const initial = offlineLibrary(data, data);
				selectedMix.current = null;
				favoritePage.current = 0;
				setHistory(data.localHistory || []);
				setLikedAlbums(new Set(data.starredAlbums));
				initial.db = catalog(initial);
				setLikes(initial.db.favs);
				delete initial.tracks;
				session.current++;
				setAccount(initial);
				go(initial.options.start, {}, true);
			}
		} catch (e) {
			if (account) notify(ui.offlineError);
			else setError(e + "Error");
		} finally {
			setBusy(false);
		}
	}
	async function logout() {
		deletion.undo();
		connected.select(null);
		setRemoteOpen(false);
		await call("logout");
		session.current++;
		syncing.current = false;

		setAccount(null);

		setNow({});
		setError("");
		go("home", {}, true);
	}
	useEffect(() => {
		login();
	}, []);
	useEffect(() => {
		if (now.error) notify(ui.playFailed);
	}, [now.error]);
	const langSelect = (
		<SelectField
			aria-label={ui.language}
			value={lang}
			onChange={(e) => language(e.target.value)}
		>
			<option value="en">English</option>
			<option value="ru">Русский</option>
		</SelectField>
	);
	if (!account)
		return (
			<main className={busy ? "login waiting" : "login"}>
				<div className="row">
					<Brand />
					{langSelect}
				</div>
				{busy ? (
					<div className="center">
						<LoaderCircle className="spin" />
						{ui.loadingMusic}
					</div>
				) : (
					<form
						onSubmit={(e) => {
							e.preventDefault();
							const form = Object.fromEntries(new FormData(e.target));
							login({ ...form, remember: !!form.remember });
						}}
					>
						<h1>{ui.signInTitle}</h1>
						<label>
							{ui.server}
							<input
								required
								name="server"
								type="url"
								inputMode="url"
								autoCapitalize="none"
								placeholder="https://music.example.com"
							/>
						</label>
						<label>
							{ui.username}
							<input
								required
								name="user"
								autoCapitalize="none"
								autoComplete="username"
							/>
						</label>
						<label>
							{ui.password}
							<input
								required
								name="password"
								autoComplete="current-password"
								type="password"
							/>
						</label>
						<label className="row">
							{ui.remember}
							<input name="remember" type="checkbox" defaultChecked />
						</label>
						{error && <p role="alert">{ui[error] || ui.offlineError}</p>}
						<button className="primary">
							{ui.signIn}
							<ChevronRight />
						</button>
						{error && (
							<button type="button" onClick={() => login()}>
								{ui.retry}
							</button>
						)}
					</form>
				)}
				{updates.visible && !busy && (
					<UpdateNotice state={updates}>
						<Brand />
					</UpdateNotice>
				)}
			</main>
		);
	function send(action, params) {
		if (selected && action === "seek") return connected.seek(params.ms);
		return connected.command(action, params).catch(() => notify(selected ? ui.remoteFailed : ui.playFailed));
	}
	async function editQueue(edit, from, to, id) {
		try {
			const state = await connected.command("editQueue", {
				edit, from, to, id, index: now.queueIndex, version: now.queueVersion,
			});
			if (!selected && state) window.updatePlayer(state);
			if (edit === "next") notify(ui.nextAdded);
		} catch {
			notify(ui.playFailed);
		}
	}
	async function remember(enabled) {
		const token = session.current;
		try {
			await call("remember", { enabled });
			if (token === session.current) setAccount((old) => ({ ...old, remember: enabled }));
		} catch {
			if (token === session.current) notify(ui.storageError);
		}
	}
	function toggle() {
		radioRequest.current++;
		setRadioBusy(false);
		send(now.playing ? "pause" : "play");
	}
	function play(
		ids,
		index = 0,
		mixKind = page.kind === "mix" ? page.groupId : -1,
		radio = page.kind === "radio" ? page.groupId : "",
	) {
		if (!ids.length) return;
		radioRequest.current++;
		setRadioBusy(false);
		const order = ids.map((i) => tracks[i].remote);
		if (
			!selected && (account.offline || !navigator.onLine) &&
			!order.some((id) => saved.has(id))
		)
			return notify(ui.noOfflineTracks);
		send("queue", {
			ids: order,
			shuffle: index === null,
			index: index ?? 0,
			mixKind,
			radio,
			favorites: selected ? undefined : likes.map((i) => tracks[i].remote),
		});
	}
	async function favorite(t) {
		const save = !likes.includes(t.id);
		try {
			revision.current++;
			await call("star", { id: t.remote, save });
			revision.current++;
			setLikes((prev) =>
				save ? [t.id, ...prev] : prev.filter((i) => i !== t.id),
			);
		} catch {
			notify(ui.favoriteFailed);
		}
	}
	function quality(k, v) {
		call("quality", { wifi: k === "wifi", rate: v })
			.then(() => setAccount((old) => ({ ...old, [k]: v })))
			.catch(() => notify(ui.storageError));
	}
	const playIcon = now.playing ? Pause : Play;
	function icon(Icon, label, action, cls = "") {
		return (
			<button aria-label={label} className={"icon " + cls} onClick={action}>
				<Icon />
			</button>
		);
	}
	function remoteButton() {
		return icon(MonitorSmartphone, ui.remoteTitle, () => setRemoteOpen(true), selected ? "casting" : "");
	}
	async function choosePlayer(player) {
		if (player?.device !== selected?.device) {
			try {
				await call("selectRemote", { player });
				if (player) setNow((state) => ({ ...state, playing: false }));
			} catch {
				notify(ui.playFailed);
				return;
			}
		}
		radioRequest.current++;
		setRadioBusy(false);
		setPanel(null);
		connected.select(player);
		setRemoteOpen(false);
		if (!player && !localNow.id) minimize();
	}
	function castButton() {
		if (selected) return null;
		const label = now.deviceName || w.outputs[now.output];
		const connected =
			now.output && now.output !== "phone" && now.output !== "output";
		return icon(
			Cast,
			label && label !== w.outputs.output
				? w.outputs.output + " · " + label
				: w.outputs.output,
			() => call("output", w.outputs).catch(() => notify(w.outputs.failed)),
			connected ? "casting" : "",
		);
	}
	function playerActions() {
		return (
			<div className="row playerActions">
				{remoteButton()}
				{castButton()}
				{[
					[MicVocal, "lyrics"],
					...(!selected && options.showSpeed && !current.removed
						? [[Gauge, "playbackSpeed"]]
						: []),
					[ListMusic, "queue"],
				].map(([Icon, id]) => (
					<button
						className="icon"
						key={id}
						aria-label={ui[id]}
						aria-pressed={panel === id}
						onClick={() => setPanel(panel === id ? null : id)}
					>
						{id === "playbackSpeed" && now.speed !== 1 ? (
							Number(now.speed?.toFixed(2)) + "×"
						) : (
							<Icon />
						)}
					</button>
				))}
			</div>
		);
	}
	const timerLabel = now.endTimer
		? ui.endTrack
		: now.timer
			? stamp(now.timer * 1000)
			: "";
	function sleep(minutes) {
		call("timer", { minutes })
			.then(() => {
				setMenu(null);
				notify(
					minutes === 0
						? ui.fadeOff
						: ui.sleepTimer +
								" · " +
								(minutes < 0 ? ui.endTrack : minutes + " " + ui.minutes),
				);
			})
			.catch(() => notify(ui.playFailed));
	}
	function transport() {
		return (
			<>
				{icon(
					SkipBack,
					shouldRestartTrack(now.playing, now.position / 1000, selected ? now.previousMode : options.previousMode)
						? ui.restartTrack
						: ui.previousTrack,
					() => send("prev"),
					"filled",
				)}
				{icon(playIcon, now.playing ? ui.pause : ui.play, toggle, "toggle")}
				{icon(SkipForward, ui.nextTrack, () => send("next"), "filled")}
			</>
		);
	}
	function text(t, badge, clickable = false) {
		return (
			<span className="meta">
				<strong>{t.name}</strong>
				<small>
					{badge}
					{clickable ? <Credits inline track={t} open={openArtist} /> : t.artist}
				</small>
			</span>
		);
	}
	function like(t) {
		return icon(
			Heart,
			likes.includes(t.id) ? ui.removeFavorite : ui.favorite,
			() => favorite(t),
			likes.includes(t.id) ? "liked" : "",
		);
	}
	function progress() {
		return (
			<input
				type="range"
				min="0"
				max={now.duration || 1}
				value={now.position || 0}
				aria-label={ui.seek}
				style={{
					"--pos": (100 * (now.position || 0)) / (now.duration || 1) + "%",
				}}
				onChange={(e) => {
					const ms = +e.target.value;
					if (!selected) setNow({ ...now, position: ms });
					send("seek", { ms });
				}}
			/>
		);
	}
	async function openRadio(seed, refresh = false) {
		if (!seed || seed.removed) return;
		const request = ++radioRequest.current;
		setMenu(null);
		setRadioBusy(true);
		try {
			const [remote, skipped] = await Promise.all([
				account.offline ? [] : Promise.race([
					discovery.lookup(seed.remote).catch(() => []),
					// A failed sonic lookup can be followed by a slower compatible provider.
					new Promise((done) => setTimeout(() => done([]), 4000)),
				]),
				recentSkips(db),
			]);
			if (request !== radioRequest.current || activeDb.current !== db) return;
			const replace = refresh && now.radio === seed.remote && current && !current.removed;
			const first = replace && current.id !== seed.id ? [seed.id, current.id] : [seed.id];
			const ids = [...first, ...recommend(db, seed.id, {
				fav: likes,
				history: recentSongs,
				similar: db.toIds(remote),
				skipped,
				exclude: first,
				count: 40 - first.length,
			})];
			if (!refresh) {
				go("group", { title: ui.radio, ids, kind: "radio", groupId: seed.remote });
				play(ids, 0, -1, seed.remote);
				return;
			}
			if (replace) {
				await call("editQueue", {
					edit: "radio", id: seed.remote, version: now.queueVersion, index: now.queueIndex,
					ids: ids.map((id) => tracks[id].remote), start: first.length - 1,
				});
			}
			if (request === radioRequest.current)
				setTrail((old) => old.map((p) => p === page ? { ...p, ids } : p));
		} catch {
			if (request === radioRequest.current) notify(ui.noMix);
		} finally {
			if (request === radioRequest.current) setRadioBusy(false);
		}
	}
	function openArtist(t) {
		if (page.kind === "artist" && page.groupId === t.artistKey) {
			reset();
			return;
		}
		go("group", {
			title: t.artist,
			ids: db.artistTracks(t.artistKey),
			kind: "artist",
			groupId: t.artistKey,
		});
	}
	function openAlbum(t) {
		if (page.key === "album" && tracks[page.record]?.albumKey === t.albumKey)
			return reset();
		go("album", { record: t.id, ids: db.group(t.id) });
	}
	async function starAlbum(t) {
		const save = !likedAlbums.has(t.albumKey);
		try {
			revision.current++;
			await call("starAlbum", { id: t.albumId, save });
			revision.current++;
			setLikedAlbums((old) => {
				const next = new Set(old);
				if (save) next.add(t.albumKey);
				else next.delete(t.albumKey);
				return next;
			});
		} catch {
			notify(ui.favoriteFailed);
		}
	}
	function downloadBadge(t) {
		return jobs.has(t.remote) ? (
			<LoaderCircle className="spin" />
		) : saved.has(t.remote) ? (
			<DownloadedIcon className="saved" role="img" aria-label={ui.downloaded} />
		) : null;
	}
	function rows(ids, end, record = false, counts, start = 0, listRows, onSelect) {
		const showPlay = key === "top" || (key === "home" && ids === db.top);
		// Duplicate entries in a playlist keep their absolute occurrence.
		const visible = ids.slice(start, end);
		let activeIndex = -1;
		if (current && !current.removed && visible.includes(current.id)) {
			for (let n = 0; n <= (now.occurrence ?? 0); n++) {
				activeIndex = ids.indexOf(current.id, activeIndex + 1);
				if (activeIndex < 0) break;
			}
		}
		return charts.renderRows(visible, counts, key === "charts", (id, offset, staging) => {
			const i = start + offset;
			const t = tracks[id], active = i === activeIndex;
			const badge = downloadBadge(t);
			const collection = key === "fav" || !!page.listKey;
			return (
				<div
					key={counts ? id : i + "-" + id}
					{...staging}
					className={"row track" + (active ? " active" : "")}
				>
					<SongTarget
						label={format(active && now.playing ? "pauseItem" : "playItem", {
							name: t.name + " · " + t.artist,
						})}
						className="main"
						select={() => {
							if (!active || !now.playing) onSelect?.();
							active ? toggle() : play(ids, i);
						}}
					>
						{counts && <span className="chartRank">{i + 1}</span>}
						{showPlay && (
							<PlayIndicator running={active && now.playing} />
						)}
						{!record && <Cover t={t} />}
						{text(t, (collection || counts) && badge, true)}
					</SongTarget>
					{!staging?.hidden && counts?.has(id) && (
						<PlayCount
							count={counts.get(id)}
							topCount={counts.get(ids[0])}
							number={number}
							quantity={quantity}
						/>
					)}
					{!collection && !counts && badge}
					{(record || collection) && like(t)}
					{icon(record ? EllipsisVertical : Ellipsis, w.more, () => setMenu(
						listRows ? { ...t, listPosition: page.positions[listRows[i].position] } : t,
					))}
				</div>
			);
		});
	}
	function heading(section, title = ui[section]) {
		return (
			<h2 className="heading shelfHeading">
				<button
					type="button"
					onClick={() => {
						if (section === "recent") setShowRecentAlbums(true);
						go(section);
					}}
				>
					{title}
					<ChevronRight aria-hidden="true" />
				</button>
			</h2>
		);
	}
	function tiles(ids, people = false, yearOnly = false) {
		return ids.map((id) => {
			const t = people ? db.artistByKey.get(id) : tracks[id];
			return (
				<div className={"tile" + (people ? " person" : "")} key={id}>
					<button
						className="tileMain"
						onClick={() => (people ? openArtist(t) : openAlbum(t))}
					>
						{people ? <ArtistPortrait track={t} /> : <Cover t={t} />}
						<strong>{people ? t.artist : t.album}</strong>
					</button>
					{!people && (
						<small>
							{yearOnly ? (
								t.year
							) : (
								<Credits track={t} open={openArtist} album />
							)}
						</small>
					)}
				</div>
			);
		});
	}
	function home() {
		return (
			<>
				<MixCarousel
					selectedMix={selectedMix}
					refreshMix={refreshMix}
					refreshing={refreshing}
					now={now}
					toggle={toggle}
					mixes={mixes}
					locale={locale}
					openArtist={openArtist}
					openWeek={() => {
						charts.openWeek();
						go("charts");
					}}
					tracks={tracks}
					play={play}
					open={go}
					settings={
						<div className="heroTools">
							{remoteButton()}
							{castButton()}
							{icon(Settings, ui.settings, () => go("settings"))}
						</div>
					}
					offline={account.offline && w.offline}
				/>
				{heading("fav", ui.favoriteTracks)}
				{likes.length ? (
					<FavoriteTracks
						ids={likes}
						tracks={tracks}
						openArtist={openArtist}
						playingId={now.playing ? current?.id : null}
						cover={(t) => <Cover t={t} />}
						badge={downloadBadge}
						select={(id, index) =>
							id === current?.id ? toggle() : play(likes, index)
						}
						menu={(event, id) => {
							event.preventDefault();
							setMenu(tracks[id]);
						}}
						format={format}
						pageRef={favoritePage}
					/>
				) : (
					<p>{ui.emptyFavorites}</p>
				)}
				{heading("recent")}
				{recent.length ? (
					<div className="shelf">{tiles(recent.slice(0, 14))}</div>
				) : (
					<p>{ui.historyEmpty}</p>
				)}
				{charts.available && (
					<>
						{heading("charts")}
						<ChartPeriods state={charts} ui={ui} />
						{chart?.ids.length
							? rows(chart.ids, 5, false, chart.counts)
							: <ChartStatus state={charts} ui={ui} />}
					</>
				)}
				{heading("new")}
				<div className="shelf">{tiles(db.newest.slice(0, 14))}</div>
				{heading("top")}
				{db.top.length ? rows(db.top, 5) : <p>{ui.topEmpty}</p>}
				{heading("artists")}
				<div className="shelf">{tiles(db.artists.slice(0, 14), true)}</div>
			</>
		);
	}
	function link(Icon, title, action, disabled = false, key = title) {
		return (
			<button className="link" key={key} onClick={action} disabled={disabled}>
				<Icon />
				<strong>{title}</strong>
				<ChevronRight />
			</button>
		);
	}
	function downloadLink(track) {
		const { working, done, disabled } = files.track(track);
		const label = working
			? ui.downloading
			: done
				? ui.removeDownload
				: expanded
					? w.downloadTrack
					: ui.download;
		return link(
			Download,
			label,
			() => {
				files.toggle(track);
				setMenu(null);
			},
			disabled,
		);
	}
	function openPlaylistDialog(initial) {
		setMenu(null);
		if (account.offline) return notify(ui.offlineError);
		setDraft(initial);
	}
	async function savePlaylist({ target, ids, name, position }) {
		const token = session.current;
		const { items, duplicate, ...list } = await call("playlistChange", {
			action: position != null ? "remove" : target ? "add" : "create",
			position,
			expectedCount: position != null ? page.entries.length : undefined,
			key: target?.key,
			name,
			ids: ids.map((id) => tracks[id].remote),
		});
		if (token !== session.current) return;
		listRevision.current++;
		setAccount((prev) => {
			const old = prev.playlists || [];
			const exists = old.some((l) => l.key === list.key);
			return {
				...prev,
				playlists: exists
					? old.map((l) => l.key === list.key ? list : l)
					: [...old, list],
			};
		});
		files.updatePlaylist(list.key, list.title, items);
		const details = { title: list.title, ...playlistItems(db, items), entries: items, listKey: list.key };
		if (!target) {
			go("group", details);
			notify(ui.playlistCreated);
		} else {
			setTrail((old) =>
				old.map((p) => p.listKey === list.key ? { ...p, ...details } : p),
			);
			notify(position != null ? ui.playlistUpdated : duplicate ? ui.alreadyAdded : format("addedTo", { name: list.title }));
		}
	}
	async function renamePlaylist(list, name) {
		const token = session.current;
		const updated = await call("playlistChange", {
			action: "rename",
			key: list.key,
			previousName: list.title,
			name,
		});
		if (token !== session.current) return;
		listRevision.current++;
		files.renamePlaylist(list.key, updated.title);
		setAccount((prev) => ({
			...prev,
			playlists: prev.playlists.map((l) => l.key === list.key ? updated : l),
		}));
		setTrail((old) =>
			old.map((p) => p.listKey === list.key ? { ...p, title: updated.title } : p),
		);
		notify(ui.playlistUpdated);
	}
	function deletePlaylist(list) {
		deletion.schedule(list);
		go("library", {}, true);
	}
	async function openPlaylist(l) {
		try {
			const items = l.items ?? (await call("playlist", { id: l.key }));
			if (!account.offline) files.updatePlaylist(l.key, l.title, items);
			go("group", { title: l.title, ...playlistItems(db, items), entries: items, listKey: l.key, readonly: l.readonly });
		} catch {
			const local = offlineLibrary(account, {
				offline: true,
				tracks: Array.from(saved, (remote) => ({ remote })),
			}).playlists.find((item) => item.key === l.key);
			if (!local) return notify(ui.playlistFailed);
			go("group", {
				title: l.title,
				...playlistItems(db, local.items),
				entries: local.items,
				listKey: l.key,
				readonly: true,
			});
		}
	}
	function albumView() {
		const t = tracks[page.record];
		const artist = t.albumArtist || t.artist;
		const artistTrack = (t.albumCredits || t.credits)[0];
		const more = moreAlbums(db, t);
		const title = w.moreBy + " " + artist;
		const albumLiked = likedAlbums.has(t.albumKey);
		const batch = files.collection("album", page.ids, t.albumKey);
		const active = current?.albumKey === t.albumKey;
		const playing = active && now.playing;
		const actions = { ...t, name: t.album, artist, record: true };
		return (
			<article key={t.albumKey}>
				<div className="albumArtwork">
					<div aria-hidden className="albumBackdrop">
						<Cover t={t} />
					</div>
					{icon(ArrowLeft, ui.back, back, "roundBack")}
					<Cover t={t} />
				</div>
				<h1>{t.album}</h1>
				<div className="albumBy">
					<ArtistPortrait track={artistTrack} />
					<Credits track={t} album open={openArtist} />
				</div>
				<small>{[w.album, t.year].filter(Boolean).join(" • ")}</small>
				<div className="albumActions">
					{t.albumId &&
						icon(
							Heart,
							albumLiked ? ui.removeFavorite : ui.favorite,
							() => starAlbum(t),
							albumLiked ? "liked" : "",
						)}
					<button
						aria-label={batch.done ? ui.removeDownload : batch.label}
						aria-pressed={batch.done}
						aria-busy={batch.working}
						className={"icon" + (batch.done ? " albumSaved" : "")}
						disabled={batch.disabled}
						onClick={() =>
							batch.done ? setMenu({ ...actions, remove: true }) : batch.start()
						}
					>
						{batch.working ? (
							<span className="transfer">{batch.label}</span>
						) : batch.done ? (
							<DownloadedIcon aria-hidden="true" />
						) : (
							<Download />
						)}
					</button>
					{icon(EllipsisVertical, w.more, () => setMenu(actions))}
					{icon(
						Shuffle,
						ui.shuffleMix,
						() => play(page.ids, null),
						"albumShuffle",
					)}
					{icon(
						playing ? Pause : Play,
						playing ? ui.pause : ui.play,
						() => (active ? toggle() : play(page.ids)),
						"albumPlay",
					)}
				</div>
				<TrackWindow count={page.ids.length}>
					{(start, end) => rows(page.ids, end, true, undefined, start)}
				</TrackWindow>
				<div className="albumTotal">
					{[
						quantity("trackCount", page.ids.length),
						duration(page.ids, tracks, lang),
					]
						.filter(Boolean)
						.join(" • ")}
				</div>
				{more.length > 0 && (
					<>
						<div className="row heading">
							<h2>{title}</h2>
							<button onClick={() => go("artistAlbums", { title, ids: more })}>
								{ui.showAll}
							</button>
						</div>
						<div className="shelf">{tiles(more.slice(0, 14))}</div>
					</>
				)}
			</article>
		);
	}
	function content() {
		if (key === "home") return home();
		if (key === "album") return albumView();
		if (key === "settings")
			return (
				<MobileSettings
					storage={
						<Storage
							files={files}
							ui={ui}
							quantity={quantity}
							language={lang}
						/>
					}
					updates={updates}
					ui={ui}
					account={account}
					change={settings}
					ping={ping}
					remember={remember}
					langSelect={langSelect}
					quality={quality}
					words={w}
					files={files}
					eqFailed={now.eqFailed}
				>
					{link(RefreshCw, w.refresh, () => refreshLibrary(true))}
					{link(Trash2, w.clear, () =>
						call("clearCache", { lang }).catch(() => notify(ui.storageError)),
					)}
					<button className="signOut" onClick={logout}>
						<LogOut size={19} aria-hidden="true" />
						{ui.signOut}
					</button>
				</MobileSettings>
			);
		function openGenre(t) {
			if (!t) return go("genres");
			go("group", {
				kind: "genre", groupId: t.genre, title: t.genre || ui.unknownGenre,
				ids: db.ids.filter((id) => tracks[id].genre === t.genre),
			});
		}
		if (key === "genres")
			return db.genres.map((t) => link(Tags, t.genre || ui.unknownGenre, () => openGenre(t)));
		if (key === "library") {
			const wave = mixes.find(m => m.kind === 1);
			return (
				<>
					{link(Heart, ui.fav, () => go("fav"))}
					{wave && link(AudioLines, ui.discover, () => go("group", {
						kind: "mix", groupId: wave.kind, ids: wave.ids, title: ui.discover,
					}))}
					{[
						[Disc3, "albums"],
						[Users, "artists"],
						[Music2, "songs"],
						[Tags, "genres"],
						...(charts.available ? [[ChartColumnIncreasing, "charts"]] : []),
						[History, "recent"],
					].map(([I, k]) => link(I, ui[k], () => go(k)))}
					<div className="mobilePlaylists">
						<h2>{ui.playlists}</h2>
						{icon(Plus, ui.createPlaylist, () => openPlaylistDialog({}))}
					</div>
					{playlists.map((l) =>
						link(ListMusic, l.title, () => openPlaylist(l)),
					)}
				</>
			);
		}
		const tuned = page.kind === "mix" && page.groupId < 2
			? mixes.find(m => m.kind === page.groupId) : null;
		const source =
			tuned?.ids || page.ids ||
			{
				fav: likes,
				top: db.top,
				charts: chart?.ids ?? [],
				albums: db.albums,
				new: db.newest,
				artists: db.artists,
				recent: showRecentAlbums ? recent : recentSongs,
			}[key] ||
			db.ids;
		const grid =
			(key === "recent" && showRecentAlbums) ||
			["new", "albums", "artists", "artistAlbums"].includes(key);
		return (
			<>
				{key === "charts" && <ChartPeriods state={charts} ui={ui} />}
				{key === "recent" && (
					<RecentSwitch
						ui={ui}
						albums={showRecentAlbums}
						onChange={(albums) => {
							setShowRecentAlbums(albums);
							setLimit(trackBatch);
							scroll.current.scrollTop = 0;
						}}
					/>
				)}
				<Collection
					key={JSON.stringify([
						key,
						page.listKey,
						page.kind,
						page.groupId,
						grid,
					])}
					page={page}
					searchStart={key === "search" && {
						profile: JSON.stringify([account.server, account.user]),
						openGenre,
						lists: playlists,
						open: (type, id) => {
							if (type === "artists") openArtist(db.artistByKey.get(id));
							else if (type === "playlists") openPlaylist(playlists[id]);
							else openAlbum(tracks[id]);
						},
						cover: (t) => <Cover t={t} />,
						children: <>
							{heading(recent.length ? "recent" : "new")}
							<div className="shelf">{tiles((recent.length ? recent : db.newest).slice(0, 14))}</div>
						</>,
					}}
					server={account.server}
					loadChart={charts.available && loadChart}
					charts={key === "charts" ? charts : null}
					artistBack={artistPage && icon(ArrowLeft, ui.back, back, "roundBack")}
					source={source}
					mixControls={tuned && {
						mix: tuned,
						value: discovery.settings(tuned.kind),
						pending: discovery.pending(tuned.kind),
						onApply: async value => {
							const next = await discovery.tune(tuned.kind, value, { skipped: recentSkips(db) });
							if (!next || activeDb.current !== db) return false;
							settings({ ["mix" + tuned.kind]: value });
							const player = activePlayer.current;
							const playing = player.now;
							if (!player.selected && playing.mixKind === tuned.kind && playing.id) {
								await call("editQueue", {
									edit: "tune", kind: tuned.kind, version: playing.queueVersion,
									index: playing.queueIndex, ids: next.ids.map(i => tracks[i].remote),
								});
							}
							return true;
						},
					}}
					radioBusy={radioBusy}
					refreshRadio={() => openRadio(tracks[db.toIds([page.groupId])[0]], true)}
					saveRadio={() => openPlaylistDialog({
						ids: page.ids, name: (ui.radio + " · " + tracks[page.ids[0]].name).slice(0, 100),
					})}
					grid={grid}
					db={db}
					likedAlbums={likedAlbums}
					recent={recent}
					ui={ui}
					quantity={quantity}
					play={play}
					files={files}
					notify={notify}
					limit={limit}
					setLimit={setLimit}
					scroll={scroll}
					tiles={tiles}
					rows={rows}
					sorting={sorting}
					setSorting={setSorting}
				/>
			</>
		);
	}
	const artistPage = page.kind === "artist" && page.ids?.length > 0;
	const editableList =
		page.listKey &&
		!page.readonly &&
		!account.offline &&
		playlists.find(
			(l) => l.key === page.listKey && l.title === page.title && !l.readonly,
		);
	const tabs = [
		[House, "home"],
		[Search, "search"],
		[Library, "library"],
	];
	return (
		<div className="screen">
			{key !== "home" && key !== "album" && !artistPage && (
				<header className="row">
					<div className="title">
						{trail.length > 1 && icon(ChevronLeft, ui.back, back)}
						{editableList ? (
							<PlaylistName
								key={editableList.key}
								list={editableList}
								lists={playlists}
								{...{ ui, notify, renaming, setRenaming }}
								save={(name) => renamePlaylist(editableList, name)}
							/>
						) : (
							<h1>{page.title || ui[key]}</h1>
						)}
					</div>
					{account.offline && <small>{w.offline}</small>}
					{editableList && (
						<button
							className="icon playlistOptions"
							aria-label={ui.playlistOptions}
							aria-expanded={!!menu?.playlist}
							onClick={() => setMenu({ playlist: editableList })}
						>
							<Ellipsis />
						</button>
					)}
					{key !== "settings" &&
						icon(Settings, ui.settings, () => go("settings"))}
				</header>
			)}
			<ArtistImages mobile load={loadArtistImages} offline={account.offline}>
				<main
					key={key}
					className={
						key === "album" ? "albumView" : key === "home" ? "homeView" : ""
					}
					ref={scroll}
				>
					{content()}
				</main>
			</ArtistImages>
			{current && (
				<div className="mini row">
					<button className="main" onClick={() => expand(true)}>
						<Cover t={current} />
						{text(current, selected && <span className="connectLabel">{deviceName(now)} · </span>)}
					</button>
					{transport()}
					<div
						style={{ width: (100 * now.position) / (now.duration || 1) + "%" }}
					/>
				</div>
			)}
			<nav>
				{tabs.map(([I, k]) => (
					<button
						key={k}
						className={trail[0].key === k ? "active" : ""}
						onClick={() => go(k, {}, true)}
					>
						<I />
						{k === "search" ? (lang === "ru" ? "Поиск" : "Search") : ui[k]}
					</button>
				))}
			</nav>
			<Transition>
				{expanded && current && (
					<div className="full" ref={full}>
						<div className="row playerHeading">
							{icon(ChevronDown, ui.close, minimize)}
							{selected ? (
								<button className="connectLabel" onClick={() => setRemoteOpen(true)}>
									<MonitorSmartphone size={17} /> {deviceName(now)}
								</button>
							) : <b>{panel ? ui[panel] : ui.now}</b>}
							<div className="nowMenu">
								{timerLabel && (
									<button
										className="sleepBadge"
										aria-label={ui.sleepTimer}
										onClick={() => setMenu({ ...current, timer: true })}
									>
										<Moon size={14} />
										{stamp(now.timer * 1000)}
									</button>
								)}
								{current.removed
									? !timerLabel &&
										icon(Moon, ui.sleepTimer, () =>
											setMenu({ ...current, timer: true }),
										)
									: icon(Ellipsis, w.more, () => setMenu(current))}
							</div>
						</div>
						{panel && !(panel === "playbackSpeed" && current.removed) ? (
							<div className="playerPanel" key={panel}>
								{panel === "playbackSpeed" ? (
									<SpeedPanel
										key={now.id}
										now={now}
										ui={ui}
										quantity={quantity}
										change={(args) => send("speed", args)}
									/>
								) : panel === "lyrics" ? (
									<LyricsPanel
										key={now.id}
										now={now}
										ui={ui}
										call={call}
										offline={account.offline}
										seek={(ms) => send("seek", { ms })}
									/>
								) : (
									<QueuePanel
										key={selected?.device || "phone"}
										remote={selected ? connected.command : null}
										current={current}
										editQueue={editQueue}
										now={now}
										ui={ui}
										call={call}
										db={db}
										toggle={toggle}
										playAt={(index) =>
											send("playAt", { version: now.queueVersion, index })
										}
										renderTrack={(t) => (
											<>
												<Cover t={t} />
												{text(t)}
											</>
										)}
									/>
								)}
							</div>
						) : (
							<Cover t={current} />
						)}
						<div className="row info">
							<div className="meta">
								<AlbumLink track={current} open={openAlbum} label={ui.goToAlbum} />
								<small>
									<Credits track={current} open={openArtist} />
								</small>
							</div>
							{!current.removed && like(current)}
						</div>
						<div>
							{progress()}
							<div className="row">
								<small>{stamp(now.position)}</small>
								{!selected && options.showQuality && now.ready && (
									<small className="audioQuality">
										{qualityLabel(current, now.audio, ui.kbps)}
									</small>
								)}
								<small>{stamp(now.duration)}</small>
							</div>
						</div>
						<div className="controls">
							<button
								className="icon mode"
								aria-label={ui.shuffleOrder}
								aria-pressed={!!now.shuffle}
								onClick={() => send("shuffle")}
							>
								<Shuffle />
							</button>
							{transport()}
							<button
								className="icon mode"
								aria-label={
									[ui.repeatOff, ui.repeatAll, ui.repeatOne][now.repeat || 0]
								}
								aria-pressed={!!now.repeat}
								onClick={() => send("repeat")}
							>
								{now.repeat === 2 ? <Repeat1 /> : <Repeat />}
							</button>
						</div>
						{playerActions()}
					</div>
				)}
			</Transition>
			{menu?.playlistAction === "delete" && (
				<DeletePlaylistDialog
					list={menu.playlist}
					{...{ ui, format }}
					submit={() => deletePlaylist(menu.playlist)}
					close={() => setMenu(null)}
				/>
			)}
			{menu?.playlist && !menu.playlistAction && (
				<div className="shade playlistPopup" onClick={back}>
					<div
						role="group"
						aria-label={ui.playlistOptions}
						onClick={(event) => event.stopPropagation()}
					>
						<button
							onClick={() => {
								setMenu(null);
								setRenaming(true);
							}}
						>
							<Pencil size={19} /> {ui.renameList}
						</button>
						<button
							className="deleteOption"
							aria-haspopup="dialog"
							onClick={() => setMenu({ ...menu, playlistAction: "delete" })}
						>
							<Trash2 size={19} /> {ui.deleteList}
						</button>
					</div>
				</div>
			)}
			<Transition>
				{menu && !menu.playlist && (
					<div className="shade" onClick={back}>
						<section onClick={(e) => e.stopPropagation()}>
							<div className="main">
								<Cover t={menu} />
								{text(menu)}
								{icon(X, ui.close, back)}
							</div>
							{menu.timer ? (
								<div className="timerSheet">
									<h2>{ui.sleepTimer}</h2>
									{timerLabel && (
										<button className="link" onClick={() => sleep(0)}>
											{ui.cancelTimer} · {timerLabel}
										</button>
									)}
									<div className="choices">
										{[5, 10, 15, 30, 45, 60].map((m) => (
											<button key={m} onClick={() => sleep(m)}>
												{m} {ui.minutes}
											</button>
										))}
									</div>
									<button className="link" onClick={() => sleep(-1)}>
										<Moon />
										{ui.endTrack}
									</button>
									<form
										onSubmit={(e) => {
											e.preventDefault();
											sleep(e.currentTarget.minutes.valueAsNumber);
										}}
									>
										<label htmlFor="minutes">{ui.customMinutes}</label>
										<div className="row">
											<input
												id="minutes"
												name="minutes"
												inputMode="numeric"
												type="number"
												defaultValue="20"
												required
												min={1}
												max={1440}
											/>
											<button className="primary">{ui.startTimer}</button>
										</div>
									</form>
								</div>
							) : menu.remove ? (
								<>
									{link(Download, ui.confirmOffline, () => {
										files.collection("album", page.ids, menu.albumKey).remove();
										setMenu(null);
									})}
									{link(X, ui.cancel, back)}
								</>
							) : menu.record ? (
								<>
									{link(Users, w.artist, () => openArtist(menu))}
									{link(Shuffle, ui.shuffleMix, () => {
										play(page.ids, null);
										setMenu(null);
									})}
									{link(Radio, ui.startRadio, () => openRadio(menu))}
								</>
							) : (
								<>
									{expanded && !selected &&
										current &&
										link(
											Moon,
											ui.sleepTimer + (timerLabel ? " · " + timerLabel : ""),
											() => setMenu({ ...current, timer: true }),
										)}
									{(key !== "album" ||
										tracks[page.record]?.albumKey !== menu.albumKey) &&
										link(Disc3, ui.goToAlbum, () => openAlbum(menu))}
									{menu.credits?.map((person) =>
										person.artist && link(
											Users,
											ui.goToArtist + " · " + person.artist,
											() => openArtist(person),
											false,
											person.artistKey,
										),
									)}
									{!menu.removed && link(ListEnd, ui.playNext, () => {
										setMenu(null);
										editQueue("next", undefined, undefined, menu.remote);
									})}
									{editableList && menu.listPosition != null && link(ListMinus, ui.removeFromList, () => {
										setMenu(null);
										savePlaylist({ target: editableList, ids: [menu.id], position: menu.listPosition })
											.catch((err) => notify(err === "changed" ? ui.listChanged : ui.listSaveFailed));
									})}
									{!menu.removed && link(ListPlus, ui.add, () =>
										openPlaylistDialog({ ids: [menu.id], choose: true }),
									)}
									{link(
										Heart,
										likes.includes(menu.id) ? ui.removeFavorite : ui.favorite,
										() => {
											favorite(menu);
											setMenu(null);
										},
									)}
									{link(Radio, ui.startRadio, () => openRadio(menu))}
									{!menu.removed && !account.offline && link(Link2,
										<>{ui.copyLink}<small>{ui.shareScope}</small></>,
										() => {
											setMenu(null);
											call("share", { id: menu.remote })
												.then(() => notify(ui.copiedLink))
												.catch(() => notify(ui.linkFailed));
										}, false, "share",
									)}
									{downloadLink(menu)}
								</>
							)}
						</section>
					</div>
				)}
			</Transition>
			<Transition>
				{remoteOpen && (
					<div className="shade" onClick={back}>
						<Remote {...{ ui, call, db, selected }} close={back} choose={choosePlayer} />
					</div>
				)}
			</Transition>
			{draft && (
				<PlaylistDialog
					mobile
					{...{ draft, db, lists: playlists, ui, quantity, format }}
					cover={(t) => <Cover t={t} />}
					save={savePlaylist}
					close={() => setDraft(null)}
				/>
			)}
			{updates.visible && !remoteOpen &&
				!draft &&
				!expanded &&
				!menu &&
				!sorting &&
				key !== "settings" && (
					<UpdateNotice state={updates}>
						<Brand />
					</UpdateNotice>
				)}
			<PlaylistToast message={busy ? ui.loadingMusic : message} {...{ deletion, ui, quantity }} />
		</div>
	);
}
createRoot(document.getElementById("root")).render(<App />);
