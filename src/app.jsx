import { SearchStart, recordSearch } from "./SearchStart";
import { searchLibrary } from "./search.js";
import { SearchResults } from "./SearchResults";
import { ClosePrompt } from "./ClosePrompt";
import { PageEnd, TrackWindow } from "./TrackWindow";
import { trackBatch } from "./trackRange.js";
import { ChartPeriods, ChartStatus, PlayCount, useTopChart } from "./Charts";
import { AlbumLink, Credits, SongTarget } from "./Credits";
import { ArtistImages, ArtistPortrait, ArtistProfile } from "./Artist";
import { FavoriteTracks, Levels, PlayIndicator } from "./FavoriteTracks";
import { SidebarLayout } from "./SidebarLayout";
import { Transition } from "./Transition";
import { DownloadButton, DownloadedIcon } from "./DownloadButton";
import { useDownloads, offlineLibrary } from "./useDownloads";
import { Fragment } from "react";
import { useSleep, SleepPanel } from "./sleep";
import { useDiscover } from "./useDiscover";
import { WaveHeader } from "./WaveHeader";
import { MoodPicker } from "./MoodPicker";
import { MixControls } from "./MixControls";
import { retuneQueue } from "./mixTuning";
import { discoverBatch, withDiscover, appendDiscover } from "./discover";
import { recommend, extendQueue, stopAutoplay } from "./radio";
import { playlistItems } from "./browse.js";
import { useBrowse } from "./useBrowse";
import { qualityLabel } from "./quality";
import { useSound } from "./useSound";
import { DeletePlaylistDialog, PlaylistDialog, PlaylistName } from "./PlaylistDialog";
import { duplicateName } from "./playlists.js";
import { PlaylistToast, usePlaylistDeletion } from "./PlaylistToast";
import { usePlaylistDrag } from "./usePlaylistDrag";
import { transitionLength, remaining } from "./sound";
import {
	readSession,
	useSessionQueue,
	useListening,
	useMediaKeys,
	useQueueDrag,
} from "./playerHooks";
import {
	makeQueue,
	downloadedQueue,
	moveUpcoming,
	toggleShuffle,
	advance,
	enqueueNext,
	pruneQueue,
} from "./queue.js";
import {
	trackTime as time,
	shouldRestartTrack,
	playbackSettings,
	readPlaybackSettings,
	playbackTiming,
} from "./playback.js";
import { UpdatesProvider } from "./updates";
import { useRemote } from "./useRemote";
import { usePreference } from "./usePreference";
import { Preferences, PlaybackSettings } from "./preferences";
import { LocaleProvider, useLocale } from "./locale";
import { Brand, Session } from "./session";
import { useContext, createContext, useMemo } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
	Moon,
	Radio,
	Download,
	House,
	AudioLines,
	Link2,
	GripVertical,
	Trash2,
	Pencil,
	Heart,
	Disc3,
	UsersRound,
	Music2,
	Library,
	ChartColumnIncreasing,
	History,
	Plus,
	ChevronRight,
	ChevronLeft,
	Settings,
	LogOut,
	Search,
	Play,
	Pause,
	SkipForward,
	SkipBack,
	Shuffle,
	Repeat2,
	Repeat1,
	Volume2,
	VolumeX,
	ListMusic,
	Maximize2,
	X,
	RefreshCw,
	Ellipsis,
	ListPlus,
	MicVocal,
	Gauge,
	Menu,
} from "lucide-react";
import { Lyrics, useAlbumFilter } from "./features";
import { RecentSwitch } from "./RecentSwitch";
import { MixBanner } from "./MixBanner";
import {
	catalog,
	homeMixes,
	withWeeklyChart,
	makeMix,
	recentAlbums,
	recentTracks,
} from "./library";
const Catalog = createContext(null);
const routeFor = key => key === "discover" ? "mix/1" : key;
const librarySections = [
	["home", House],
	["fav", Heart],
	["discover", AudioLines],
	["albums", Disc3],
	["artists", UsersRound],
	["songs", Music2],
	["genres", Library],
	["charts", ChartColumnIncreasing],
	["recent", History],
];
function TrackLead({ art, number, running }) {
	const Glyph = running ? Pause : Play;
	return (
		<span
			aria-hidden="true"
			className={"trackLead" + (number ? " numbered" : "")}
		>
			{number && <span className="num">{number}</span>}
			<Cover n={art} />
			<span className="trackAction">
				{running && <Levels />}
				<Glyph className="trackGlyph" fill="currentColor" size={17} />
			</span>
		</span>
	);
}
function Icon({
	icon: El,
	label,
	onClick,
	size = 20,
	cls = "",
	solid = false,
	...props
}) {
	return (
		<button
			type="button"
			className={"icon " + cls}
			title={label}
			aria-label={label}
			onClick={onClick}
			{...props}
		>
			<El size={size} fill={solid ? "currentColor" : "none"} />
		</button>
	);
}
function PlaylistTitle({ list, lists, editing, rename, remove, notify }) {
	const { ui, format } = useLocale();
	const menu = useRef(null);
	const [confirming, setConfirming] = useState(false);
	const [renaming, setRenaming] = useState(false);

	return (
		<div className="playlistTitle">
			<PlaylistName
				{...{ list, lists, ui, notify, renaming, setRenaming }}
				disabled={editing}
				save={rename}
			/>
			<Icon
				icon={Ellipsis}
				label={ui.playlistOptions}
				popovertarget="playlistOptions"
				disabled={editing}
			/>
			<div
				id="playlistOptions"
				className="context playlistMenu"
				popover="auto"
				ref={menu}
				role="group"
				aria-label={ui.playlistOptions}
			>
				<button
					onClick={() => {
						menu.current.hidePopover();
						setRenaming(true);
					}}
				>
					<Pencil /> {ui.renameList}
				</button>
				<hr />
				<button
					className="deleteOption"
					aria-haspopup="dialog"
					onClick={() => {
						menu.current.hidePopover();
						setConfirming(true);
					}}
				>
					<Trash2 /> {ui.deleteList}
				</button>
			</div>
			{confirming && (
				<DeletePlaylistDialog
					{...{ list, ui, format }}
					submit={remove}
					close={() => setConfirming(false)}
				/>
			)}
		</div>
	);
}
function Cover({ n, cls = "", loading = "lazy" }) {
	const [failed, setFailed] = useState(null);

	const source = "sawnic://cover/?id=" + encodeURIComponent(n);
	return (
		<span aria-hidden className={"art " + cls}>
			<Music2 size={20} />
			{n && failed !== n && (
				<img
					alt=""
					loading={loading}
					draggable={false}
					decoding="async"
					src={source}
					onError={() => setFailed(n)}
				/>
			)}
		</span>
	);
}
function Title({ children, right, onOpen }) {
	const { ui } = useLocale();
	return (
		<div className="section-title">
			<h2 className={onOpen ? "sectionLink" : undefined}>
				{onOpen ? (
					<button type="button" onClick={onOpen}>
						<span>{children}</span>
						<span className="subtle" aria-hidden="true">
							{ui.showAll}
							{!right && <ChevronRight size={16} />}
						</span>
					</button>
				) : (
					children
				)}
			</h2>
			{right && <div className="row">{right}</div>}
		</div>
	);
}
function Shelf({ title, ids, people, onSelect, onPlay }) {
	const { ui } = useLocale();
	const ref = useRef(null);
	const slide = (d) =>
		ref.current.scrollBy({
			left: d * ref.current.clientWidth,
			behavior: "smooth",
		});
	return (
		<section>
			<Title
				onOpen={() => onSelect()}
				right={
					<>
						<Icon
							cls="round"
							icon={ChevronLeft}
							size={18}
							label={ui.scrollBack}
							onClick={() => slide(-1)}
						/>
						<Icon
							cls="round"
							icon={ChevronRight}
							size={18}
							label={ui.scrollForward}
							onClick={() => slide(1)}
						/>
					</>
				}
			>
				{title}
			</Title>
			<div ref={ref} className="shelf">
				{ids.map((id) => (
					<Tile key={id} {...{ people, id, onSelect, onPlay }} />
				))}
			</div>
		</section>
	);
}
function Tile({ people, id, onSelect, onPlay, yearOnly }) {
	const { format } = useLocale();
	const { all, artistByKey, openArtist } = useContext(Catalog);
	const t = people ? artistByKey.get(id) : all[id];
	return (
		<div className={"tile " + (people ? "artist" : "")}>
			<button className="tileMain" onClick={() => onSelect(id)}>
				{people ? <ArtistPortrait track={t} /> : <Cover n={t.art} />}
				<strong>{people ? t.artist : t.album}</strong>
			</button>
			{!people && (
				<small title={yearOnly ? undefined : t.albumArtist || t.artist}>
					{!yearOnly && <Credits track={t} open={openArtist} album />}
					{!yearOnly && t.year ? " · " : ""}
					{t.year}
				</small>
			)}
			<Icon
				cls="pop"
				label={format("playItem", { name: people ? t.artist : t.album })}
				size={19}
				solid
				icon={Play}
				onClick={() => onPlay(id)}
			/>
		</div>
	);
}
function ServerStatus({ server }) {
	const { ui } = useLocale();
	const [status, setStatus] = useState("checking");
	useEffect(() => {
		let active = true,
			pending = false;
		async function check() {
			if (pending || document.hidden) return;
			pending = true;
			const state = await window.sawnic.serverStatus().catch(() => "offline");
			if (active) setStatus(state);
			pending = false;
		}
		check();
		const timer = setInterval(check, 30000);
		document.addEventListener("visibilitychange", check);
		return () => {
			active = false;
			clearInterval(timer);
			document.removeEventListener("visibilitychange", check);
		};
	}, [server]);
	return (
		<div className="serverStatus" role="status" aria-live="polite">
			<span>{new URL(server).host}</span>
			<strong data-status={status}>{ui["server_" + status]}</strong>
		</div>
	);
}
function App({ data: initialData, account, logout, setAccount }) {
	const [data, setData] = useState(initialData);
	const checkOnOpen = useRef(initialData.cached);
	const [syncError, setSyncError] = useState(false);
	const favRevision = useRef(0);
	const [saving, setSaving] = useState(false);

	const { ui, quantity, format, number } = useLocale();
	const { library, albums, artists, favs, recent, initialLists } = data;
	const charts = useTopChart(window.sawnic.charts, data);
	const { chart } = charts;
	const [localMixes, setMixList] = useState(() => homeMixes(data));
	const [selectedMix, selectMix] = useState(null);
	const initial = account.user[0].toUpperCase();
	const [limit, setLimit] = useState(trackBatch);
	const [queueLimit, setQueueLimit] = useState(trackBatch);
	const [loadingList, setLoadingList] = useState(false);
	const [failedList, setFailedList] = useState(null);
	const [listAttempt, retryList] = useState(0);
	const pending = useRef(new Set());
	const [draft, setDraft] = useState(null);
	const [editing, setEditing] = useState(false),
		[sharing, setSharing] = useState(false);
	const listRevision = useRef(0);
	const [mobile, setMobile] = useState(false);
	const nav = librarySections.filter(([key]) => key !== "charts" || charts.available);
	const [hidden, setHidden] = usePreference("hiddenSections", []);
	const [startPage, setStartPage] = usePreference("startPage", "home");
	const [doubleClickTracks, setDoubleClickTracks] = usePreference(
		"doubleClickTracks",
		true,
	);
	// Charts availability is only known after the startup route is chosen.
	const startPages = [...nav.map(([key]) => key), "new", "top"].filter(
		(key) => key === "home" || (key !== "charts" && !hidden.includes(key)),
	);
	const initialPage = startPages.includes(startPage) ? startPage : "home";
	const [trail, setTrail] = useState([routeFor(initialPage)]),
		[pos, setPos] = useState(0),
		[query, setQuery] = useState(null);
	const [storedLists, setLists] = useState(initialLists),
		[fav, setFav] = useState(favs),
		[history, setHistory] = useState(recent);
	const files = useDownloads(account, library, fav, ui, notify, {
		list: window.sawnic.downloads,
		playlists: initialLists,
		toIds: data.toIds,
		fetchPlaylist: window.sawnic.playlist,
		bytes: window.sawnic.downloadBytes,
		clear: window.sawnic.clearDownloads,
		change: window.sawnic.download,
		offline: data.offline,
	});
	const { saved: downloads, jobs: pendingFiles } = files;
	const [focusTray, setFocusTray] = useState(false);
	const [panel, setPanel] = useState(""),
		[menu, setMenu] = useState(null),
		[notice, say] = useState("");
	const all = useMemo(
		() =>
			library.map((t) => {
				if (t.name && t.album && t.artist && t.genre) return t;
				return {
					...t,
					name: t.name || ui.untitled,
					album: t.album || ui.unknownAlbum,
					artist: t.artist || ui.unknownArtist,
					genre: t.genre || ui.unknownGenre,
				};
			}),
		[library, ui],
	);
	const profile = JSON.stringify([account.server, account.user]);
	const deletion = usePlaylistDeletion({
		session: profile,
		submit: window.sawnic.playlistChange,
		notify,
		ui,
		onDeleted(key) {
			listRevision.current++;
			files.forgetPlaylist(key);
			setLists((prev) =>
				prev.map((l) => l.key === key
					? { ...l, hidden: true, loaded: true, ids: [], count: 0 }
					: l),
			);
		},
	});
	// Preserve the indices used in navigation even when a server sync arrives.
	const lists = useMemo(
		() => deletion.hidden.size
			? storedLists.map((l) => deletion.hidden.has(l.key) ? { ...l, hidden: true } : l)
			: storedLists,
		[storedLists, deletion.hidden],
	);
	const sessionKey = "sawn.queue." + profile;
	const [saved] = useState(() => readSession(sessionKey, initialData));
	const [albumHistory, rememberAlbums] = usePreference(
		"albumHistory." + sessionKey,
		[],
	);
	const [showRecentAlbums, setShowRecentAlbums] = usePreference(
		"showRecentAlbums",
		false,
	);
	const recentSongs = useMemo(
		() => recentTracks(data, albumHistory),
		[data, albumHistory],
	);
	const recentShelf = useMemo(
		() => recentAlbums(data, albumHistory),
		[data, albumHistory],
	);
	const discovery = useDiscover(data, window.sawnic.discover, fav, recentSongs, profile, localMixes);
	const mixList = useMemo(
		() => withWeeklyChart(data, withDiscover(localMixes, discovery.mix, discovery.personal), charts.weekly),
		[data, localMixes, discovery.mix, discovery.personal, charts.weekly],
	);
	const [playback, setPlayback] = useState(
		() =>
			saved?.queue ?? {
				...makeQueue(mixList[0].ids),
				discover: mixList[0].kind === 1,
				mixKind: mixList[0].kind,
			},
	);
	const drag = useQueueDrag(playback, setPlayback, moveUpcoming);
	const playlistDrag = usePlaylistDrag(
		data,
		!editing && !data.offline && !hidden.includes("playlists"),
		(target, id) => changeList("add", target, { song: id }),
	);
	const { entries: queue, index, random } = playback;
	const [playing, setPlaying] = useState(false),
		[elapsed, setElapsed] = useState(saved?.elapsed ?? 0),
		[savedVolume, saveVolume] = usePreference("volume", 72),
		[muted, setMuted] = usePreference("muted", false),
		[repeat, setRepeat] = useState(saved?.repeat ?? 0);
	// The idle player starts with the same song as the banner. Never
	// replace a user's saved, edited or already playing queue on a late reply.
	const initialQueue = useRef(saved ? null : playback);
	useEffect(() => {
		if (playing) initialQueue.current = null;
		const initial = initialQueue.current;
		if (initial && discovery.mix) {
			setPlayback((q) =>
				q === initial ? { ...makeQueue(discovery.mix.ids), discover: true, mixKind: 1 } : q,
			);
			initialQueue.current = null;
		}
	}, [discovery.mix, playing]);
	const volume = muted
		? 0
		: savedVolume > 0 && savedVolume <= 100
			? savedVolume
			: 72;
	function setVolume(value) {
		setMuted(!value);
		if (value) saveVolume(value);
	}
	const [dense, setDense] = usePreference("dense", false),
		[duration, setDuration] = useState(0),
		[mp3Fallback, setMp3Fallback] = useState(false);
	const [shortSearch, setShortSearch] = useState(false);
	const input = useRef(null),
		audio = useRef(null),
		main = useRef(null),
		timer = useRef();
	useEffect(() => {
		const observer = new ResizeObserver(([entry]) => {
			setShortSearch(entry.contentRect.width < 190);
		});
		observer.observe(input.current);
		return () => observer.disconnect();
	}, []);
	const searching = query !== null;
	const page = searching ? "search" : trail[pos],
		current = all[queue[index].id],
		mix = mixList.find((m) => m.kind === selectedMix) ?? mixList[0];
	const sound = useSound(audio, volume, current.replayGain);
	const { autoplay, previousMode, showSpeed } = sound.settings;
	const [streamInfo, setStreamInfo] = useState(null);
	useEffect(
		() => window.sawnic.streamInfo((source) => {
			if (source.url === audio.current?.src) setStreamInfo(source);
		}),
		[],
	);
	const source = streamInfo?.id === current.remote ? streamInfo : null;
	const quality = sound.settings.showQuality && qualityLabel(
		current,
		source ?? (mp3Fallback ? { limit: 320 } : null),
		ui.kbps,
	);
	const [rate, setRate] = useState(() => readPlaybackSettings(profile));
	const { speed, preservePitch } = playbackSettings(rate, showSpeed);
	useEffect(() => {
		try {
			localStorage.setItem("sawn.playback." + profile, JSON.stringify(rate));
		} catch {}
	}, [profile, rate]);
	function changePlayback(patch) {
		setRate((previous) => ({ ...previous, ...patch }));
	}
	const sleep = useSleep(audio, sound, setPlaying);
	const countdown =
		sleep.left == null
			? sleep.end
				? ui.endTrack
				: ui.sleepTimer
			: time(sleep.left);
	const [radio, setRadio] = useState(null);
	const skipped = useRef([]);
	const lastExtension = useRef(null);
	useEffect(() => {
		if (!autoplay || repeat) {
			lastExtension.current = null;
			setPlayback(stopAutoplay);
			return;
		}
		if (!playing || playback.autoStopped) return;
		if (playback.discover && !data.offline && navigator.onLine) {
			if (queue.length - index > 4) return;
			let cancelled = false;
			const exclude = queue
				.slice(
					Math.max(0, index - Math.min(60, Math.floor(data.ids.length / 2))),
				)
				.map((e) => e.id);
			const anchor = fav.includes(current.id)
				? current.id
				: queue[index - 1]?.id;
			// Combine the track change and its history update into a single lookup.
			const timer = setTimeout(() => {
				discoverBatch(data, discovery.lookup, {
					settings: discovery.settings(1),
					fav,
					history,
					skipped: skipped.current,
					exclude,
					anchor,
					offset: queue.length + (playback.discoverTrim || 0),
					count: 7,
					sources: 2,
				}).then((ids) => {
					if (cancelled) return;
					// Don't replace a new playlist or undo an edit while the server was responding.
					setPlayback((q) =>
						q !== playback
							? q
							: ids.length
								? appendDiscover(q, ids)
								: extendQueue(q, data, {
										settings: discovery.settings(1),
										fav,
										history,
										skipped: skipped.current,
									}),
					);
				});
			}, 80);
			return () => {
				clearTimeout(timer);
				cancelled = true;
			};
		}
		if (queue.length - index > 3) return;
		// Removing a recommendation should not cause it to immediately reappear.
		if (lastExtension.current === queue[index]) return;
		// Prepare the next batch before the last item. A slow or unavailable
		// provider must not leave the queue empty or replace a manual edit.
		let cancelled = false;
		const settings = playback.discover ? discovery.settings(1)
			: playback.mixKind === 0 ? discovery.settings(0) : undefined;
		const anchor = library[queue.at(-1).id]?.remote;
		const finish = (ids) => {
			if (cancelled) return;
			cancelled = true;
			const extended = extendQueue(playback, data, {
				fav, history, skipped: skipped.current, similar: data.toIds(ids), settings,
			});
			if (extended !== playback) {
				lastExtension.current = queue[index];
				setPlayback(q => q === playback ? extended : q);
			}
		};
		if (!anchor || data.offline || !navigator.onLine) { finish([]); return; }
		const timeout = setTimeout(() => finish([]), queue.length - index === 1 ? 900 : 2500);
		discovery.lookup(anchor).then(finish, () => finish([]));
		return () => { cancelled = true; clearTimeout(timeout); };
	}, [autoplay, repeat, playing, playback, data, history, fav]);
	const total = duration || current.seconds;
	const listening = useListening(
		saved,
		current,
		total,
		(id) => {
			setData((prev) => {
				const library = prev.library.slice();
				library[id] = {
					...library[id],
					plays: library[id].plays + 1,
					played: new Date().toISOString(),
				};
				const top = prev.ids
					.filter((i) => library[i].plays > 0)
					.sort((a, b) => library[b].plays - library[a].plays);
				return { ...prev, library, top };
			});
		},
		() => notify(ui.statsFailed),
	);
	useSessionQueue(
		sessionKey,
		playback,
		library,
		repeat,
		elapsed,
		current.remote,
		listening.stats,
	);
	const transport = {
		play: () => setPlaying(true),
		pause: () => setPlaying(false),
		nexttrack: () => next(),
		previoustrack: () => next(-1),
	};
	const remote = useRemote(profile, {
		audio, playback, library, data, transport, playing, repeat, speed, total, elapsed,
		deck: sound.deck, previousMode, seek, playQueue, setPlayback, setRepeat,
	});
	useMediaKeys(current, playing, previousMode, {
		...transport,
		stop: () => {
			setPlaying(false);
			seek(0);
		},
		seekto: ({ seekTime }) => {
			if (Number.isFinite(seekTime))
				seek(Math.max(0, Math.min(total, seekTime)));
		},
		seekforward: ({ seekOffset }) =>
			seek(Math.min(total, elapsed + (seekOffset || 10))),
		seekbackward: ({ seekOffset }) =>
			seek(Math.max(0, elapsed - (seekOffset || 10))),
	});
	const results = useMemo(() => searchLibrary(data, lists, query), [data, lists, query]);
	const base = useMemo(() => {
		const ids = data.ids;
		return {
			fav,
			albums,
			artists,
			songs: ids,
			recent: showRecentAlbums ? recentShelf : recentSongs,
			new: data.newest,

			top: data.top,
			charts: chart?.ids ?? [],

			search: results?.songs ?? [],
		};
	}, [data, results, fav, recentShelf, recentSongs, showRecentAlbums, chart]);
	const albumFilter = useAlbumFilter(
		data,
		history,
		() => {
			setLimit(trackBatch);
			main.current.scrollTop = 0;
		},
		page === "albums",
	);
	const [kind, ...parts] = page.split("/"),
		key = parts.join("/");
	const pageMix = mixList.find((m) => m.kind === Number(key)) ?? mixList[0];
	const album =
		kind === "album"
			? all[key]
			: kind === "artist"
				? data.artistByKey.get(key)
				: null;
	const list = kind === "list" ? lists[key] : null;
	const browse = useBrowse(
		data,
		list?.key ? "list/" + list.key : page,
		list?.ids ?? base[page],
		() => {
			setLimit(trackBatch);
			main.current.scrollTop = 0;
		},
		downloads,
	);
	const station = page === "radio" ? radio : null;
	const content = useMemo(
		() =>
			album
				? kind === "artist"
					? data.artistTracks(key)
					: data.group(album.id)
				: list
					? (browse.ids ?? list.ids)
					: station
						? station.ids
						: kind === "genre"
							? data.ids.filter((i) => library[i].genre === library[key].genre)
							: kind === "mix"
								? pageMix.ids
								: page === "albums"
									? albumFilter.ids
									: (browse.ids ?? base[page] ?? []),
		[page, base, mixList, list, station, albumFilter.ids, browse.ids],
	);
	const pageTitle = album
		? kind === "artist"
			? album.artist
			: album.album
		: list
			? list.title
			: kind === "genre"
				? all[key].genre
				: kind === "mix"
					? ui[pageMix.nameKey]
					: page === "search"
						? ui.searchResults
						: ui[page];
	function notify(s) {
		clearTimeout(timer.current);
		say(s);
		timer.current = setTimeout(() => say(""), 2600);
	}
	function close() {
		setMenu(null);
		setPanel("");
		setMobile(false);
	}
	function openArtist(person) {
		go("artist/" + person.artistKey);
	}
	function openAlbum(track) {
		go("album/" + track.id);
	}
	function currentTitle(children) {
		return (
			<AlbumLink track={current} open={openAlbum} label={ui.goToAlbum}>
				{children}
			</AlbumLink>
		);
	}
	function changeSearch(value) {
		setLimit(trackBatch);
		setQuery(value);
		main.current.scrollTop = 0;
	}
	function go(p) {
		setLimit(trackBatch);
		close();
		setQuery(null);
		if (trail[pos] !== p) {
			setTrail([...trail.slice(0, pos + 1), p]);
			setPos(pos + 1);
		}
		main.current.scrollTop = 0;
	}
	const canBack = !!pos || searching;
	const canForward = pos < trail.length - 1 && !searching;
	function move(d) {
		if (d < 0 ? !canBack : !canForward) return;
		setLimit(trackBatch);
		close();
		if (searching) {
			changeSearch(null);
			input.current.blur();
			return;
		}
		setPos((v) => Math.max(0, Math.min(v + d, trail.length - 1)));
		main.current.scrollTop = 0;
	}
	async function toggleFav(id) {
		if (pending.current.has(id)) return;
		const liked = !fav.includes(id);
		pending.current.add(id);
		try {
			await window.sawnic.star(all[id].remote, liked);
			favRevision.current++;
			setFav((f) => (liked ? [id, ...f] : f.filter((i) => i !== id)));
		} catch {
			notify(ui.favoriteFailed);
		} finally {
			pending.current.delete(id);
		}
	}
	useEffect(() => {
		let active = true;
		setLoadingList(false);
		setFailedList(null);
		if (list?.key && !list.loaded) {
			setLoadingList(true);
			window.sawnic
				.playlist(list.key)
				.then((remoteIds) => {
					if (!active) return;
					files.updatePlaylist(list.key, list.title, remoteIds);
					setLists((prev) =>
						prev.map((l) =>
							l === list
								? { ...l, ...playlistItems(data, remoteIds), loaded: true }
								: l,
						),
					);
				})
				.catch(() => {
					if (!active) return;
					const saved = offlineLibrary(account, {
						offline: true,
						tracks: [...downloads].map((remote) => ({ remote })),
					}).playlists.find((l) => l.key === list.key);
					if (!saved) setFailedList(list);
					else
						setLists((prev) =>
							prev.map((l) =>
								l === list
									? {
											...l,
											...playlistItems(data, saved.items),
											loaded: true,
											readonly: true,
										}
									: l,
							),
						);
				})
				.finally(() => {
					if (active) setLoadingList(false);
				});
		}
		return () => {
			active = false;
		};
	}, [list, listAttempt]);
	useEffect(() => {
		let closed = false,
			busy = false,
			last = 0;
		async function sync() {
			if (closed || busy || Date.now() - last < 20000) return;
			busy = true;
			last = Date.now();
			const atStart = favRevision.current;
			const listsAtStart = listRevision.current;
			try {
				const fresh = await window.sawnic.sync();
				if (closed) return;
				setSyncError(Boolean(fresh?.playlistsUnavailable));
				if (!fresh) return;
				const next = catalog(fresh, data);
				const active = new Set(next.ids);
				setData(next);
				setPlayback((q) => pruneQueue(q, active));
				if (atStart === favRevision.current && !pending.current.size)
					setFav(next.favs);
				setHistory((prev) =>
					[
						...new Set([
							...prev.filter((id) => !data.recent.includes(id)),
							...next.recent,
							...prev,
						]),
					]
						.filter((id) => active.has(id))
						.slice(0, 100),
				);
				if (listsAtStart === listRevision.current)
					setLists((prev) => {
						const incoming = new Map(
							fresh.playlistsUnavailable
								? []
								: next.initialLists.map((l) => [l.key, l]),
						);
						const updated = prev.map((l) => {
							if (!l.key || fresh.playlistsUnavailable)
								return { ...l, ids: l.ids.filter((id) => active.has(id)) };
							const item = incoming.get(l.key);
							incoming.delete(l.key);
							return item || { ...l, hidden: true, loaded: true, ids: [] };
						});
						return [...updated, ...incoming.values()];
					});
				setMixList((prev) => homeMixes(next, prev));
			} catch {
				if (!closed) setSyncError(true);
			} finally {
				busy = false;
			}
		}
		if (checkOnOpen.current) {
			checkOnOpen.current = false;
			sync();
		}
		const timer = setInterval(sync, 60000);
		window.addEventListener("focus", sync);
		window.addEventListener("online", sync);
		return () => {
			closed = true;
			clearInterval(timer);
			window.removeEventListener("focus", sync);
			window.removeEventListener("online", sync);
		};
	}, [data]);
	async function remember(enabled) {
		setSaving(true);
		try {
			setAccount(await window.sawnic.remember(enabled));
		} catch {
			notify(ui.storageError);
		} finally {
			setSaving(false);
		}
	}
	function jump(seconds) {
		sound.cancel();
		if (!audio.current.hasAttribute("src")) audio.current.src = current.url;
		audio.current.currentTime = seconds;
		setElapsed(seconds);
		setPlaying(true);
	}
	function togglePanel(name) {
		setMenu(null);
		setMobile(false);
		setPanel((v) => (v === name ? "" : name));
	}
	function transition(target) {
		if (!target || !playing || !sound.settings.fade) return 0;
		const t = all[target.entries[target.index].id];
		if (t.id === current.id) return 0;
		return transitionLength(sound.settings.fade, audio.current, t.seconds, speed);
	}
	function playQueue(nextQueue, direction = 1) {
		if (data.offline || !navigator.onLine) {
			nextQueue = downloadedQueue(nextQueue, library, downloads, direction);
			if (!nextQueue) {
				setPlaying(false);
				return notify(ui.noOfflineTracks);
			}
		}
		sound.swap(transition(nextQueue));
		listening.reset();
		setQueueLimit(trackBatch);
		setPlayback(nextQueue);
		setPlaying(true);
		setElapsed(0);
		if (nextQueue.entries[nextQueue.index].id === current.id && current.url) {
			audio.current.currentTime = 0;
			if (playing) startAudio();
		}
	}
	function play(q, i = 0, shuffle = random) {
		if (!q.length) return;
		if (searching && q === content) recordSearch(profile, query);
		const station = mixList.find((m) => m.kind < 2 && m.ids === q);
		const wave = station?.kind === 1;
		// Keep the 6:1 sequence unless Shuffle was explicitly requested.
		const next = makeQueue(q, i, wave ? i === null : shuffle);
		if (wave) next.discover = true;
		if (station) next.mixKind = station.kind;
		playQueue(next);
	}
	function select(q, i, active) {
		if (active && (playing || elapsed > 0)) {
			if (searching && q === content && !playing) recordSearch(profile, query);
			setPlaying(!playing);
		} else play(q, i);
	}
	function startRadio(seed, refresh = false) {
		const replace = !refresh || playback.source === radio?.ids;
		const keep = refresh && replace && current.id !== seed;
		// Keep the playing song in the same slot while refreshing the selection.
		const first = keep ? [seed, current.id] : [seed];
		const start = first.length - 1;
		function selection(similar) {
			return [
				...first,
				...recommend(data, seed, {
					fav,
					history,
					similar,
					skipped: skipped.current,
					exclude: first,
					count: 40 - first.length,
				}),
			];
		}
		const ids = selection([]);
		const song = !data.offline && library[seed].remote;
		const initial = { seed, ids, loading: !!song };
		setRadio(initial);
		go("radio");
		const order = makeQueue(ids, start);
		if (replace) {
			if (refresh || (current.id === seed && playing)) setPlayback(order);
			else playQueue(order);
		}
		if (!song) return;
		discovery.lookup(song)
			.catch(() => [])
			.then((remote) => {
				const similar = data.toIds(remote);
				const updated = similar.length ? selection(similar) : ids;
				setRadio((r) =>
					r === initial ? { seed, ids: updated, loading: false } : r,
				);
				// Never overwrite a queue edited while the server was responding.
				if (replace && updated !== ids)
					setPlayback((q) => (q === order ? makeQueue(updated, start) : q));
			});
	}
	function next(d = 1, ended = false) {
		if (
			d < 0 &&
			shouldRestartTrack(playing, audio.current.currentTime, previousMode)
		) {
			jump(0);
			return;
		}
		if (!ended && d === 1 && elapsed < 20)
			skipped.current = [
				current.id,
				...skipped.current.filter((id) => id !== current.id),
			].slice(0, 30);
		const target = advance(playback, d, ended, repeat);
		if (target) playQueue(target, d);
		else {
			listening.reset();
			setElapsed(0);
			setPlaying(false);
		}
	}
	function startAudio(fallback = false) {
		const a = audio.current;
		if (fallback || a.error || !a.hasAttribute("src")) {
			setMp3Fallback(fallback);
			setStreamInfo(null);
			const url = new URL(current.url);
			if (fallback) url.searchParams.set("format", "mp3");
			// Chromium can reuse a failed media response for the same URL.
			if (a.error) url.searchParams.set("retry", String(Date.now()));
			a.src = url.href;
			if (elapsed > 0) a.currentTime = elapsed;
		}
		sound.start();
		const source = a.src;
		a.play().catch((err) => {
			// Media errors are handled by onError. Ignore rejected plays from an old source.
			if (err.name !== "AbortError" && !a.error && a.src === source) {
				notify(ui.playFailed);
				setPlaying(false);
			}
		});
	}
	function playbackError(e) {
		const a = e.currentTarget;
		if (!a.error || !a.src) return;
		const params = new URL(a.src).searchParams;
		if (params.get("id") !== String(current.remote)) return;
		window.sawnic.playback(null);
		if (
			playing &&
			a.error.code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED &&
			!params.has("format") &&
			current.format?.toLowerCase() !== "mp3"
		) {
			startAudio(true);
			return;
		}
		// The server can disappear between syncs while the OS still reports a network.
		if (playing && !downloads.has(current.remote)) {
			const local = downloadedQueue(playback, library, downloads);
			if (local) return playQueue(local);
		}
		notify(ui.playFailed);
		setPlaying(false);
	}
	// A stalled request can leave the audio element without an error for a
	// long time. Check reachability only while waiting for the first frame.
	useEffect(() => {
		if (!playing || !downloads.size || downloads.has(current.remote)) return;
		const a = audio.current;
		let cancelled = false;
		const stalled = () =>
			!cancelled &&
			a === audio.current &&
			!a.error &&
			a.readyState < HTMLMediaElement.HAVE_CURRENT_DATA;
		const timer = setTimeout(async () => {
			if (!stalled()) return;
			const status = await window.sawnic.serverStatus().catch(() => "offline");
			if (status !== "offline" || !stalled()) return;
			const local = downloadedQueue(playback, library, downloads);
			if (local) playQueue(local);
			else {
				setPlaying(false);
				notify(ui.noOfflineTracks);
			}
		}, 1800);
		return () => {
			cancelled = true;
			clearTimeout(timer);
		};
	}, [playing, current.remote, playback, downloads, library]);
	function publishTrack() {
		const a = audio.current;
		if (!a || a.paused || a.ended) return;
		window.sawnic.playback({
			title: current.name,
			artist: current.artist,
			...playbackTiming(a, current.seconds),
		});
	}
	useEffect(
		() => () => {
			window.sawnic.playback(null);
		},
		[],
	);
	function seek(n) {
		sound.cancel();
		setElapsed(n);
		if (audio.current.hasAttribute("src") && total)
			audio.current.currentTime = n;
	}
	const menuRef = useRef(null);
	useLayoutEffect(() => {
		if (!menu) return;
		// Collaborations add a separate action per artist.
		const el = menuRef.current;
		const top = Math.min(menu.y, innerHeight - el.offsetHeight - 8);
		el.style.top = Math.max(8, top) + "px";
	}, [menu]);
	function options(e, id, row = null) {
		e.preventDefault();
		e.stopPropagation();
		setPanel("");
		setMenu({
			id,
			row,
			x: Math.max(6, Math.min(e.clientX, innerWidth - 246)),
			y: e.clientY,
		});
	}
	function openPlaylistDialog(initial) {
		if (editing) return;
		if (data.offline) return notify(ui.offlineError);
		close();
		setDraft(initial);
	}
	async function copyLink(id) {
		if (sharing) return;
		setSharing(true);
		try {
			await window.sawnic.copyTrackLink(all[id].remote);
			notify(ui.copiedLink);
		} catch {
			notify(ui.linkFailed);
		} finally {
			setSharing(false);
		}
	}
	function deletePlaylist() {
		deletion.schedule(list);
		// Do not leave a deleted playlist behind the Back button.
		const history = trail.slice(0, pos).filter((entry) => entry !== page);
		if (history.at(-1) !== "home") history.push("home");
		setTrail(history);
		setPos(history.length - 1);
		setLimit(trackBatch);
		close();
		main.current.scrollTop = 0;
	}
	async function changeList(action, target, options = {}) {
		const { song, name, position, fromDialog } = options;
		if (editing) return;
		const title = name?.trim();
		if ((action === "create" || action === "rename") && !title) return;
		if (title && duplicateName(lists, title, target?.key))
			return notify(ui.duplicateList);
		setEditing(true);
		try {
			const result = await window.sawnic.playlistChange({
				action,
				key: target?.key,
				track: Array.isArray(song)
					? song.map((id) => all[id].remote)
					: song == null
						? undefined
						: all[song].remote,
				name: title,
				position,
			});
			listRevision.current++;
			if (action === "create") {
				const next = {
					...result,
					ids: Array.isArray(song) ? song : song == null ? [] : [song],
					loaded: true,
				};
				setLists((prev) => [...prev, next]);
				go("list/" + lists.length);
				notify(ui.playlistCreated);
				return;
			}
			setLists((prev) =>
				prev.map((l) => {
					if (l.key !== target.key) return l;
					if (action === "rename") return { ...l, title };
					return {
						...l,
						...playlistItems(data, result.entries),
						loaded: true,
						count: result.entries.length,
					};
				}),
			);
			if (action === "rename") files.renamePlaylist(target.key, title);
			if (result?.entries) files.updatePlaylist(target.key, target.title, result.entries);
			if (action === "remove") close();
			notify(
				action === "add"
					? result.duplicate
						? ui.alreadyAdded
						: format("addedTo", { name: target.title })
					: ui.playlistUpdated,
			);
		} catch (err) {
			if (fromDialog) throw err;
			if (err.message.endsWith("changed")) {
				setLists((prev) =>
					prev.map((l) => (l.key === target.key ? { ...l, loaded: false } : l)),
				);
				notify(ui.listChanged);
			} else notify(ui.listSaveFailed);
		} finally {
			setEditing(false);
		}
	}
	useEffect(() => {
		const a = audio.current;
		a.pause();
		a.removeAttribute("src");
		setMp3Fallback(false);
		setStreamInfo(null);
		setDuration(0);
		a.load();
	}, [current.id]);
	useEffect(() => {
		audio.current.preservesPitch = preservePitch;
	}, [preservePitch, sound.deck]);
	useEffect(() => {
		const a = audio.current;
		// New streams and retries reset playbackRate to defaultPlaybackRate.
		a.defaultPlaybackRate = speed;
		if (a.playbackRate === speed) return;
		a.playbackRate = speed;
		if (a.paused) return;
		const timer = setTimeout(publishTrack, 300);
		return () => clearTimeout(timer);
	}, [speed, current.id, sound.deck]);

	useEffect(() => {
		if (!playing) {
			sound.cancel();
			audio.current.pause();
			return;
		}

		startAudio();
	}, [playing, current.id]);
	useEffect(() => {
		// Chromium also emits native app commands for these buttons. Handle
		// only the DOM events so one physical press moves exactly one page.
		const mouseup = (e) => {
			if (e.button !== 3 && e.button !== 4) return;
			if (draft || document.querySelector("dialog:modal")) return;
			e.preventDefault();
			move(e.button === 3 ? -1 : 1);
		};
		const keydown = (e) => {
			// Let the open picker handle Escape before the surrounding drawer.
			if (draft || document.querySelector("dialog:modal, :popover-open, select:open"))
				return;
			if (e.key === "Escape") {
				close();
				if (searching) changeSearch(null);
				input.current.blur();
				return;
			}
			if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
				e.preventDefault();
				input.current.focus();
				input.current.select();
				return;
			}
			if (
				/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) ||
				e.target.isContentEditable
			)
				return;
			if (e.code === "Space" && e.target.tagName !== "BUTTON") {
				e.preventDefault();
				setPlaying(!playing);
			}
		};
		window.addEventListener("keydown", keydown);
		window.addEventListener("mouseup", mouseup);
		return () => {
			window.removeEventListener("keydown", keydown);
			window.removeEventListener("mouseup", mouseup);
		};
	});
	function downloaded(t, size = 17) {
		return (
			downloads.has(t.remote) && (
				<DownloadedIcon
					size={size}
					className="accent"
					role="img"
					aria-label={ui.downloaded}
				/>
			)
		);
	}
	function heart(id) {
		return (
			<Icon
				cls={fav.includes(id) ? "accent" : ""}
				label={fav.includes(id) ? ui.removeFavorite : ui.favorite}
				icon={Heart}
				solid={fav.includes(id)}
				onClick={() => toggleFav(id)}
			/>
		);
	}
	function downloadCurrent() {
		return (
			<DownloadButton
				key={current.remote}
				compact
				batch={files.track(current)}
				ui={ui}
				notify={notify}
			/>
		);
	}
	function trackRows(q, end = q.length, mode = "normal", counts, start = 0) {
		const showPlay = mode === "top" || (mode === "normal" && page === "top");
		return (
			<div className={"tracks " + mode}>
				{charts.renderRows(q.slice(start, end), counts, page === "charts", (id, offset, staging) => {
					const i = start + offset;
					const row = browse.rows?.[i]?.position ?? i;
					const position =
						mode === "normal" ? (list?.positions?.[row] ?? row) : null;
					const t = all[id],
						active =
							mode !== "queue" &&
							id === current.id &&
							(playback.source !== q ||
								queue[index].slot === null ||
								queue[index].slot === i);
					return (
						<Fragment key={counts ? id : i + "-" + id}>
							{mode === "queue" &&
								queue[index + i + 1]?.auto &&
								(i === 0 || !queue[index + i]?.auto) && (
									<h4 className="radioNext">
										<Radio size={16} />
										{ui.recommendedNext}
									</h4>
								)}
							<div
								{...staging}
								className={"track " + (active ? "active" : "")}
								{...playlistDrag.track(id)}
								{...(mode === "queue" ? drag.row(index + i + 1) : {})}
								onContextMenu={(e) => options(e, id, position)}
							>
								{mode === "queue" && (
									<button
										className="queueGrip"
										title={ui.moveTrack}
										aria-label={ui.moveTrack}
										{...drag.handle(index + i + 1)}
									>
										<GripVertical size={17} />
									</button>
								)}
								<SongTarget
									className="trackmain"
									doubleClick={doubleClickTracks}
									label={format(active && playing ? "pauseItem" : "playItem", {
										name: t.name + " · " + t.artist,
									})}
									select={() =>
										mode === "queue"
											? playQueue({ ...playback, index: index + i + 1 })
											: mode === "mini"
												? setPlaying(!playing)
												: select(q, i, active)
									}
								>
									{showPlay ? (
										<span className="trackLead">
											<PlayIndicator running={active && playing} />
											<Cover n={t.art} />
										</span>
									) : (
										<TrackLead
											number={i + 1}
											art={t.art}
											running={active && playing}
										/>
									)}
									<span className="meta">
										{mode === "mini" ? currentTitle() : <strong>{t.name}</strong>}
										<small className="trackArtist">
											{downloaded(t, 14)}
											<Credits track={t} open={openArtist} />
										</small>
									</span>
								</SongTarget>
								<button
									className="albumlink"
									onClick={() => go("album/" + t.id)}
								>
									{t.album}
								</button>
								{!staging?.hidden && counts?.has(id) && (
									<PlayCount
										count={counts.get(id)}
										topCount={counts.get(q[0])}
										number={number}
										quantity={quantity}
									/>
								)}
								{page === "top" && mode === "normal" && (
									<small>{quantity("playCount", t.plays)}</small>
								)}
								{heart(id)}
								<small className="dur">
									{t.seconds ? time(t.seconds) : "—"}
								</small>
								{mode === "queue" ? (
									<Icon
										label={ui.removeQueue}
										icon={X}
										size={18}
										onClick={() =>
											setPlayback({
												...playback,
												autoStopped:
													playback.autoStopped || queue.length === index + 2,
												entries: queue.filter((_, k) => k !== index + i + 1),
											})
										}
									/>
								) : (
									<Icon
										label={format("trackMenu", { name: t.name })}
										icon={Ellipsis}
										onClick={(e) => options(e, id, position)}
									/>
								)}
							</div>
						</Fragment>
					);
				})}
			</div>
		);
	}
	function favorites() {
		return (
			<section className="homeFavorites">
				<Title onOpen={() => go("fav")}>{ui.favoriteTracks}</Title>
				{fav.length ? (
					<FavoriteTracks
						doubleClick={doubleClickTracks}
						ids={fav}
						tracks={all}
						openArtist={openArtist}
						playingId={playing ? current.id : null}
						cover={(t) => <Cover n={t.art} />}
						badge={(t) => downloaded(t, 14)}
						select={(id, i) => select(fav, i, current.id === id)}
						menu={options}
						dragSource={playlistDrag.track}
						format={format}
					/>
				) : (
					<p>{ui.emptyFavorites}</p>
				)}
			</section>
		);
	}
	async function refreshMix() {
		if (mix.kind < 2 && !data.offline && navigator.onLine) {
			const suggested = await discovery.refresh(mix.kind, {
				skipped: skipped.current,
				exclude: mix.ids.slice(0, Math.min(3, Math.floor(data.ids.length / 4))),
			});
			if (suggested) return suggested;
		}
		if (mix.serverMix) return notify(ui.noMix);
		const refreshed = makeMix(data, mix.kind, fav, history, discovery.settings(mix.kind), skipped.current);
		if (!refreshed) return notify(ui.noMix);
		return refreshed;
	}
	function commitMix(refreshed) {
		if (!refreshed) return notify(ui.coverLoadFailed);
		if (refreshed.kind < 2) discovery.commit(refreshed);
		else setMixList((prev) => prev.map((m) => (m === mix ? refreshed : m)));
		notify(ui.mixUpdated);
	}
	function shelf(section) {
		const people = section === "artists";
		return (
			<Shelf
				title={ui[section]}
				ids={(section === "recent" ? recentShelf : base[section]).slice(0, 30)}
				people={people}
				onPlay={(id) => play(people ? data.artistTracks(id) : data.group(id))}
				onSelect={(id) => {
					if (id === undefined && section === "recent")
						setShowRecentAlbums(true);
					go(id === undefined ? section : (people ? "artist/" : "album/") + id);
				}}
			/>
		);
	}
	function mostPlayed() {
		const section = "top",
			tracks = base.top;
		return (
			<section>
				<Title onOpen={() => go(section)}>{ui[section]}</Title>
				{tracks.length ? trackRows(tracks, 6, "top") : <p>{ui.topEmpty}</p>}
			</section>
		);
	}
	function home() {
		// An automatic update still controls the current station. An explicit
		// refresh gives Play a new list, without interrupting the old one.
		const activeMix =
			playback.source === mix.ids ||
			(playback.mixKind === mix.kind && !mix.refreshed) ||
			(mix.kind === 1 && playback.discover && !mix.refreshed);
		return (
			<>
				<MixBanner
					mix={mix}
					mixes={mixList}
					select={selectMix}
					library={all}
					Cover={Cover}
					open={() => {
						if (!mix.counts) return go("mix/" + mix.kind);
						charts.openWeek();
						go("charts");
					}}
					openArtist={openArtist}
					refresh={refreshMix}
					commit={commitMix}
					playing={playing && activeMix}
					toggle={() => (activeMix ? setPlaying(!playing) : play(mix.ids))}
					play={(slot) => play(mix.ids, slot, slot === null || random)}
				/>
				{favorites()}
				{recentShelf.length ? (
					shelf("recent")
				) : (
					<section>
						<Title onOpen={() => go("recent")}>{ui.recent}</Title>
						<p>{ui.historyEmpty}</p>
					</section>
				)}
				{charts.available && (
					<section>
						<Title onOpen={() => go("charts")}>{ui.charts}</Title>
						<ChartPeriods state={charts} ui={ui} />
						{chart?.ids.length
							? trackRows(chart.ids, 5, "normal", chart.counts)
							: <ChartStatus state={charts} ui={ui} />}
					</section>
				)}
				{shelf("new")}
				{mostPlayed()}
				{shelf("artists")}
			</>
		);
	}
	function openCollection() {
		if (list?.loaded && !list.hidden) return files.playlist(list);
		if (page === "fav") return files.collection(page, fav);
		if (!content.length) return null;
		if (album)
			return files.collection(
				kind,
				content,
				kind === "artist" ? album.artistKey : album.albumKey,
			);
		if (kind === "genre")
			return files.collection(kind, content, library[key].genre);
		if (kind === "mix") return files.collection(kind, content, pageMix.kind);
		if (station && !station.loading)
			return files.collection("radio", content, library[station.seed].remote);
		if (page === "top" || page === "recent")
			return files.collection(page, content);
		return null;
	}
	function view() {
		if (searching && !query.trim())
			return (
				<SearchStart
					key={profile}
					ui={ui}
					profile={profile}
					genres={data.genres}
					openGenre={(t) => go(t ? "genre/" + t.id : "genres")}
					cover={(t) => <Cover n={t.art} />}
					onSearch={(text) => {
						changeSearch(text);
						input.current.focus();
					}}
				>
					{shelf(recentShelf.length ? "recent" : "new")}
				</SearchStart>
			);
		const grid =
				page === "artists" ||
				(page === "recent" && showRecentAlbums) ||
				page === "albums" ||
				page === "new",
			people = page === "artists";
		const batch = !grid && openCollection();
		const mixOptions = kind === "mix" && pageMix.kind < 2 && {
			ui, mix: pageMix,
			value: discovery.settings(pageMix.kind),
			pending: discovery.pending(pageMix.kind),
			onApply: async value => {
				const next = await discovery.tune(pageMix.kind, value, { skipped: skipped.current });
				if (!next) return false;
				setPlayback(q => retuneQueue(q, pageMix.kind, next.ids));
				return true;
			},
		};
		const actions = !grid && (!!content.length || batch?.syncable) && (
			<div className="row collectionActions">
				<button className="primary" disabled={!content.length} onClick={() => play(content)}>
					<Play size={18} fill="currentColor" />
					{ui.play}
				</button>
				<Icon
					icon={Shuffle}
					label={ui.shuffle}
					disabled={!content.length}
					onClick={() => play(content, null, true)}
				/>
				{batch && (
					<DownloadButton
						key={batch.key}
						compact
						className="saveCollection"
						batch={batch}
						ui={ui}
						notify={notify}
					/>
				)}
				{mixOptions && <MixControls key={pageMix.kind} {...mixOptions} />}
				{kind !== "artist" && (
					<small>{quantity("trackCount", content.length)}</small>
				)}
			</div>
		);
		if (results)
			return (
				<SearchResults
					ui={ui}
					db={data}
					quantity={quantity}
					results={results}
					lists={lists}
					cover={(t) => <Cover n={t.cover} />}
					tools={actions}
					reset={() => { main.current.scrollTop = 0; }}
					tracks={(start, end, preview) =>
						trackRows(content, end, preview ? "top" : "normal", undefined, start)}
					open={(type, id) => {
						recordSearch(profile, query);
						if (type === "playlists") go("list/" + id);
						else if (type === "artists") openArtist(data.artistByKey.get(id));
						else openAlbum(all[id]);
					}}
					onPlay={(type, id) => {
						if (type === "songs") return play(content, content.indexOf(id));
						recordSearch(profile, query);
						play(type === "artists" ? data.artistTracks(id) : data.group(id));
					}}
				/>
			);
		return (
			<div className="page">
				{kind === "artist" && album ? (
					<ArtistProfile
						track={album}
						ids={content}
						db={data}
						server={account.server}
						loadChart={charts.available && window.sawnic.charts}
						renderPopular={(c) => trackRows(c.ids, 5, "normal", c.counts)}
						{...{ ui, quantity, actions }}
						renderAlbums={(ids) =>
							ids.map((id) => (
								<Tile
									key={id}
									id={id}
									yearOnly
									onSelect={(id) => go("album/" + id)}
									onPlay={(id) => play(data.group(id))}
								/>
							))
						}
					/>
				) : mixOptions && pageMix.kind === 1 ? (
					<WaveHeader title={pageTitle}>{actions}</WaveHeader>
				) : (
					<div className={album ? "pagehead albumHead" : "pagehead"}>
						{station && <Cover n={all[station.seed].art} />}
						{(album || kind === "mix") && (
							<Cover
								n={
									album ? album.art : library[pageMix.ids[pageMix.slots[0]]].art
								}
							/>
						)}
						<div>
							{list?.key && !list.hidden && !list.readonly && !data.offline ? (
								<PlaylistTitle
									key={JSON.stringify([list.key, list.title])}
									{...{ list, lists, editing, notify }}
									rename={(name) => changeList("rename", list, { name, fromDialog: true })}
									remove={deletePlaylist}
								/>
							) : (
								<h1>{pageTitle}</h1>
							)}
							{page === "charts" && <ChartPeriods state={charts} ui={ui} />}
							{page === "recent" && (
								<RecentSwitch
									ui={ui}
									albums={showRecentAlbums}
									onChange={(albums) => {
										setShowRecentAlbums(albums);
										setLimit(trackBatch);
										main.current.scrollTop = 0;
									}}
								/>
							)}
							{station && (
								<>
									<p>
										{all[station.seed].name} ·{" "}
										<Credits track={all[station.seed]} open={openArtist} />
									</p>
									<div className="row playlistActions">
										<Icon
											icon={RefreshCw}
											label={ui.refreshRadio}
											disabled={station.loading}
											onClick={() => startRadio(station.seed, true)}
										/>
										<Icon
											icon={ListPlus}
											label={ui.saveRadio}
											disabled={station.loading}
											onClick={() => {
												openPlaylistDialog({
													ids: station.ids,
													name: (ui.radio + " · " + all[station.seed].name).slice(0, 100),
												});
											}}
										/>
									</div>
								</>
							)}
							{album && (
								<p>
									<Credits track={album} open={openArtist} album />
									{album.year ? " · " + album.year : ""}
								</p>
							)}
							{actions}
						</div>
					</div>
				)}
				{mixOptions && <MoodPicker key={pageMix.kind} {...mixOptions} />}
				{(!list || list.loaded) && browse.controls}
				{page === "albums" && albumFilter.controls}
				{browse.controls &&
				(!list || list.ids.length > 0) &&
				!content.length ? (
					<p>
						{page === "fav" && !fav.length ? ui.emptyFavorites : ui.noFiltered}
					</p>
				) : page === "albums" && !content.length ? (
					<p>{ui.noAlbums}</p>
				) : page === "genres" ? (
					<div className="genres">
						{data.genres.slice(0, limit).map(({ id, art }) => (
							<button key={id} onClick={() => go("genre/" + id)}>
								<Cover n={art} />
								<strong>{all[id].genre}</strong>
							</button>
						))}
					</div>
				) : page === "recent" && !content.length ? (
					<p>{ui.historyEmpty}</p>
				) : grid ? (
					<div className="grids">
						{content.slice(0, limit).map((id) => (
							<Tile
								key={id}
								{...{ id, people }}
								onSelect={(id) => go((people ? "artist/" : "album/") + id)}
								onPlay={(id) =>
									play(people ? data.artistTracks(id) : data.group(id))
								}
							/>
						))}
					</div>
				) : loadingList ? (
					<p>{ui.loadingPlaylist}</p>
				) : list && failedList === list ? (
					<div role="alert">
						<p>{ui.playlistFailed}</p>
						<button
							className="resetNav"
							onClick={() => retryList((n) => n + 1)}
						>
							<RefreshCw size={16} />
							{ui.retry}
						</button>
					</div>
				) : page === "charts" && !content.length ? (
					<ChartStatus state={charts} ui={ui} />
				) : content.length ? (
					<TrackWindow key={page} count={content.length}>
						{(start, end) => trackRows(content, end, "normal",
							page === "charts" ? chart?.counts : undefined, start)}
					</TrackWindow>
				) : (
					<p>
						{page === "search"
							? ui.noResults
							: list?.key
								? list.readonly || list.count ? ui.playlistEmpty : ui.playlistHint
								: page === "top"
									? ui.topEmpty
									: page === "recent"
										? ui.historyEmpty
										: ui.playlistHint}
					</p>
				)}
				{(page === "genres" ? data.genres.length > limit : grid && content.length > limit) && (
					<PageEnd limit={limit} setLimit={setLimit} />
				)}
			</div>
		);
	}
	function sidePanel() {
		if (panel === "speed") {
			return (
				<aside className="drawer speedDrawer" aria-label={ui.playbackSpeed}>
					<div className="speedTrack">
						<Cover n={current.art} />
						<div className="meta">
							{currentTitle()}
							<small>
								<Credits track={current} open={openArtist} />
							</small>
						</div>
						<Icon icon={X} label={ui.close} onClick={close} />
					</div>
					<PlaybackSettings
						speed={speed}
						preservePitch={preservePitch}
						setSpeed={(speed) => changePlayback({ speed })}
						setPreservePitch={(preservePitch) =>
							changePlayback({ preservePitch })
						}
					/>
				</aside>
			);
		}
		const titles = {
			sleep: ui.sleepTimer,
			queue: ui.queue,
			now: ui.now,
			settings: ui.settings,
			profile: ui.profile,
			lyrics: ui.lyrics,
		};
		return (
			<aside
				className={
					"drawer " +
					(panel === "lyrics"
						? "lyricsDrawer"
						: panel === "settings"
							? "settingsDrawer"
							: "")
				}
			>
				<Title right={<Icon icon={X} label={ui.close} onClick={close} />}>
					{titles[panel]}
				</Title>
				{panel === "sleep" && (
					<SleepPanel sleep={sleep} countdown={countdown} close={close} />
				)}
				{panel === "lyrics" && (
					<Lyrics
						openArtist={openArtist}
						title={currentTitle()}
						key={current.remote}
						track={current}
						elapsed={elapsed}
						jump={jump}
					/>
				)}
				{panel === "queue" && (
					<>
						<small>{ui.now}</small>
						{trackRows([current.id], 1, "mini")}
						<div className="section-title">
							<h3>{ui.upNext}</h3>
							<button
								className="subtle"
								disabled={queue.length <= index + 1}
								onClick={() =>
									setPlayback({
										...playback,
										autoStopped: true,
										entries: queue.slice(0, index + 1),
									})
								}
							>
								{ui.clear}
							</button>
						</div>
						{queue.length <= index + 1 ? (
							<p>{ui.queueEmpty}</p>
						) : (
							<>
								{trackRows(
									queue
										.slice(index + 1, index + 1 + queueLimit)
										.map((entry) => entry.id),
									queueLimit,
									"queue",
								)}
								{queue.length > index + 1 + queueLimit && (
									<PageEnd limit={queueLimit} setLimit={setQueueLimit} />
								)}
							</>
						)}
					</>
				)}
				{panel === "now" && (
					<>
						<Cover n={current.art} cls="jumbo" />
						<Title
							right={
								<>
									{downloadCurrent()}
									{heart(current.id)}
								</>
							}
						>
							{currentTitle(current.name)}
						</Title>
						<p>
							<Credits track={current} open={openArtist} />
						</p>
						<p>{currentTitle(current.album)}</p>
						{quality && <small className="audioQuality">{quality}</small>}
						<button className="link" onClick={() => togglePanel("lyrics")}>
							<MicVocal />
							{ui.lyrics}
						</button>
						<div className="row">{controls()}</div>
					</>
				)}
				{panel === "profile" && (
					<>
						<div className="row">
							<span className="avatar">{initial}</span>
							<div className="meta">
								<strong>{account.user}</strong>
								<small>
									{quantity("trackCount", data.ids.length)} ·{" "}
									{quantity("albumCount", albums.length)}
								</small>
							</div>
						</div>
						<ServerStatus server={account.server} />
						<button className="signOut" onClick={() => {
							deletion.undo();
							logout();
						}}>
							<LogOut size={18} aria-hidden="true" />
							{ui.signOut}
						</button>
					</>
				)}
				{panel === "settings" && (
					<Preferences
						remote={remote}
						focusTray={focusTray}
						setFocusTray={setFocusTray}
						{...{
							account,
							remember,
							saving,
							syncError,
							dense,
							setDense,
							files,
							sound: sound.settings,
							sleep,
							countdown,
							startPage: initialPage,
							startPages,
							setStartPage,
							doubleClickTracks,
							setDoubleClickTracks,
							hidden,
							setHidden,
						}}
						format={
							mp3Fallback
								? [current.format, "mp3"].filter(Boolean).join(" → ")
								: current.format
						}
						sections={[...nav, ["playlists", ListMusic]]}
					/>
				)}
			</aside>
		);
	}
	function controls() {
		return (
			<>
				<Icon
					icon={Shuffle}
					label={ui.shuffleOrder}
					cls={random ? "accent" : ""}
					aria-pressed={random}
					onClick={() => setPlayback(toggleShuffle(playback))}
					size={18}
				/>
				<Icon
					icon={SkipBack}
					label={
						shouldRestartTrack(playing, elapsed, previousMode)
							? ui.restartTrack
							: ui.previousTrack
					}
					solid
					onClick={() => next(-1)}
				/>
				<Icon
					icon={playing ? Pause : Play}
					cls="master"
					solid
					label={playing ? ui.pause : ui.resume}
					onClick={() => setPlaying(!playing)}
				/>
				<Icon
					icon={SkipForward}
					label={ui.nextTrack}
					solid
					onClick={() => next()}
				/>
				<Icon
					icon={repeat === 2 ? Repeat1 : Repeat2}
					label={[ui.repeatOff, ui.repeatAll, ui.repeatOne][repeat]}
					cls={repeat ? "accent" : ""}
					onClick={() => setRepeat((repeat + 1) % 3)}
					size={18}
				/>
			</>
		);
	}
	const historyControls = (
		<div className="historyControls">
			<Icon
				cls="prev"
				icon={ChevronLeft}
				label={ui.back}
				disabled={!canBack}
				onClick={() => move(-1)}
			/>
			<Icon
				cls="forward"
				icon={ChevronRight}
				label={ui.forward}
				disabled={!canForward}
				onClick={() => move(1)}
			/>
		</div>
	);
	return (
		<Catalog.Provider
			value={{ all, artistByKey: data.artistByKey, openArtist }}
		>
			<ClosePrompt
				openSettings={() => {
					setMenu(null);
					setMobile(false);
					setFocusTray(true);
					setPanel("settings");
				}}
			/>
			<SidebarLayout
				className={(mobile ? "mobile " : "") + (dense ? "dense" : "")}
				onClick={() => setMenu(null)}
			>
				{[0, 1].map((d) => (
					<audio
						key={d}
						crossOrigin="anonymous"
						preload="none"
						data-active={sound.deck === d}
						{...(sound.deck === d
							? {
									ref: audio,
									onLoadedMetadata: () =>
										setDuration(
											Number.isFinite(audio.current.duration)
												? audio.current.duration
												: 0,
										),
									onTimeUpdate: (e) => {
										const a = e.currentTarget;
										if (!a.currentSrc || a.ended || a.error) return;
										listening.progress(a);
										setElapsed(a.currentTime);
										if (
											playing &&
											!sleep.end &&
											sound.settings.fade &&
											!a.paused &&
											!a.seeking &&
											// Crossfading hands progress tracking to the next song.
											a.currentTime >= a.duration * 0.75 &&
											remaining(a) <= sound.settings.fade
										) {
											const target = advance(playback, 1, true, repeat);
											if (
												target &&
												remaining(a) <= transition(target) &&
												remaining(a) > 0
											)
												playQueue(target);
										}
									},
									onSeeking: () => {
										listening.stats.current.last = null;
									},
									onPause: () => window.sawnic.playback(null),
									onSeeked: (e) => {
										listening.stats.current.last = e.currentTarget.currentTime;
										publishTrack();
									},
									onPlaying: (e) => {
										sound.playing();
										listening.begin(e.currentTarget);
										publishTrack();
										rememberAlbums((old) =>
											old[0] === current.remote
												? old
												: [
														current.remote,
														...old.filter((id) => id !== current.remote),
													].slice(0, 100),
										);
										setHistory((h) =>
											h[0] === current.id
												? h
												: [
														current.id,
														...h.filter((i) => i !== current.id),
													].slice(0, 100),
										);
									},
									onEnded: (e) => {
										listening.progress(e.currentTarget);
										window.sawnic.playback(null);
										if (sleep.end) {
											sleep.pause();
											listening.reset();
											e.currentTarget.currentTime = 0;
											setElapsed(0);
										} else next(1, true);
									},
									onError: playbackError,
								}
							: {})}
					/>
				))}
				<aside className="rail" id="librarySidebar">
					<div className="railHead">
						<button
							aria-label="Sawnic"
							className="brand"
							onClick={() => go("home")}
						>
							<Brand />
						</button>
						{historyControls}
					</div>
					<nav>
						{nav
							.filter(([p]) => !hidden.includes(p))
							.map(([p, I]) => (
								<button
									title={ui[p]}
									aria-current={page === routeFor(p) ? "page" : undefined}
									className={"link " + (page === routeFor(p) ? "selected" : "")}
									key={p}
									onClick={() => go(routeFor(p))}
								>
									<I size={21} />
									<span>{ui[p]}</span>
								</button>
							))}
					</nav>
					{!hidden.includes("playlists") && (
						<>
							{" "}
							<div className="divider" />
							<div className="playlisthead">
								<b>{ui.playlists}</b>
								<Icon
									label={ui.createPlaylist}
									disabled={editing}
									icon={Plus}
									onClick={() => openPlaylistDialog({})}
								/>
							</div>
							<div className="playlists">
								{lists.map((l, i) => (
									<button
										key={i}
										hidden={l.hidden}
										title={l.title}
										{...playlistDrag.target(l)}
										className={
											"link " + (page === "list/" + i ? "selected" : "")
										}
										onClick={() => go("list/" + i)}
									>
										<Cover n={l.cover || all[l.ids[0]]?.art} />
										<span className="meta">
											<strong>{l.title}</strong>
											<small>
												{quantity("trackCount", l.count ?? l.ids.length)}
											</small>
										</span>
									</button>
								))}
							</div>
						</>
					)}
				</aside>
				<header>
					<div className="row tools">
						<Icon
							cls="burger"
							icon={Menu}
							label={ui.openMenu}
							onClick={() => {
								setMobile(true);
								setPanel("");
							}}
						/>
						{historyControls}
					</div>
					<label className="search">
						<Search size={19} />
						<input
							ref={input}
							value={query ?? ""}
							placeholder={shortSearch ? ui.search : ui.placeholder}
							aria-label={ui.search}
							onFocus={() => {
								close();
								if (!searching) changeSearch("");
							}}
							onKeyDown={(e) => {
								if (results?.best && e.key === "Enter" && !e.nativeEvent.isComposing)
									recordSearch(profile, query);
							}}
							onChange={(e) => changeSearch(e.target.value)}
						/>
						{searching ? (
							<Icon
								label={query ? ui.clearSearch : ui.close}
								size={16}
								icon={X}
								onClick={() => {
									changeSearch(query ? "" : null);
									if (query) input.current.focus();
								}}
							/>
						) : (
							<kbd>Ctrl K</kbd>
						)}
					</label>
					<div className="row account">
						<Icon
							icon={Settings}
							label={ui.settings}
							onClick={() => togglePanel("settings")}
						/>
						<button
							className="avatar"
							aria-label={ui.profile}
							onClick={() => togglePanel("profile")}
						>
							{initial}
						</button>
					</div>
				</header>
				<main
					ref={main}
					inert={panel === "settings" ? "" : undefined}
					onClick={() => {
						if (panel) close();
					}}
				>
					<ArtistImages
						load={window.sawnic.artistImages}
						offline={data.offline}
					>
						{page === "home" ? home() : view()}
					</ArtistImages>
				</main>
				{panel === "settings" && (
					<div className="settingsDismiss" aria-hidden="true" onClick={close} />
				)}
				{mobile && (
					<button className="scrim" onClick={close} aria-label={ui.closeMenu} />
				)}
				<Transition>{panel && sidePanel()}</Transition>
				<footer>
					<div className="footLeft row">
						<div
							className="row current"
							{...playlistDrag.track(current.id)}
							onContextMenu={(e) => options(e, current.id)}
						>
							<button
								className="currentCover"
								aria-label={ui.now}
								onClick={() => togglePanel("now")}
							>
								<Cover n={current.art} />
							</button>
							<div className="meta">
								{currentTitle()}
								<small>
									<Credits track={current} open={openArtist} />
								</small>
								{quality && <small className="audioQuality" title={quality}>{quality}</small>}
							</div>
						</div>
						{sleep.active && (
							<button
								type="button"
								className="timerButton accent"
								aria-expanded={panel === "sleep"}
								aria-label={ui.sleepTimer}
								title={ui.sleepTimer + " · " + countdown}
								onClick={() => togglePanel("sleep")}
							>
								<Moon size={16} />
								<span>{sleep.left == null ? "–:––" : countdown}</span>
							</button>
						)}
					</div>
					<div className="middle">
						<div className="row controls">{controls()}</div>
						<div className="row progress">
							<span>{time(elapsed)}</span>
							<input
								aria-label={ui.seek}
								type="range"
								min="0"
								max={total || 1}
								step="0.1"
								value={Math.min(total, elapsed)}
								style={{
									"--value": (total ? (elapsed * 100) / total : 0) + "%",
								}}
								onChange={(e) => seek(+e.target.value)}
							/>
							<span>{time(total)}</span>
						</div>
					</div>
					<div className="row footRight">
						{showSpeed && (
							<button
								type="button"
								className={
									"icon speedButton" +
									(panel === "speed" || speed !== 1 ? " accent" : "")
								}
								aria-label={ui.playbackSpeed}
								title={ui.playbackSpeed}
								aria-expanded={panel === "speed"}
								onClick={() => togglePanel("speed")}
							>
								<Gauge size={20} />
								{speed !== 1 && (
									<span>{number(Number(speed.toFixed(2)))}×</span>
								)}
							</button>
						)}
						{heart(current.id)}
						<Icon
							icon={MicVocal}
							label={ui.lyrics}
							cls={panel === "lyrics" ? "accent" : ""}
							onClick={() => togglePanel("lyrics")}
						/>
						<Icon
							icon={ListMusic}
							cls={panel === "queue" ? "accent" : ""}
							label={ui.queue}
							onClick={() => togglePanel("queue")}
						/>
						<div
							className="row volume"
							onWheel={(e) =>
								setVolume(
									Math.min(100, Math.max(0, volume - Math.sign(e.deltaY) * 4)),
								)
							}
						>
							<Icon
								icon={volume ? Volume2 : VolumeX}
								label={volume ? ui.mute : ui.unmute}
								onClick={() => setMuted(!muted)}
							/>
							<input
								type="range"
								aria-label={ui.volume}
								value={volume}
								style={{ "--value": volume + "%" }}
								onChange={(e) => setVolume(+e.target.value)}
							/>
						</div>
						<Icon
							icon={Maximize2}
							size={18}
							label={ui.now}
							cls="expand"
							onClick={() => togglePanel("now")}
						/>
					</div>
				</footer>
				<Transition>
					{menu && (
						<div ref={menuRef} className="context" style={{ left: menu.x }}>
							<strong>{all[menu.id].name}</strong>
							<button onClick={() => play([menu.id])}>
								<Play />
								{ui.play}
							</button>
							<button onClick={() => startRadio(menu.id)}>
								<Radio size={18} />
								{ui.startRadio}
							</button>
							<button onClick={() => toggleFav(menu.id)}>
								<Heart />
								{fav.includes(menu.id) ? ui.removeFavorite : ui.favorite}
							</button>
							<button
								onClick={() => {
									setPlayback(enqueueNext(playback, menu.id));
									notify(ui.nextAdded);
								}}
							>
								<ListMusic />
								{ui.playNext}
							</button>
							<button disabled={sharing} onClick={() => copyLink(menu.id)}>
								<Link2 />
								<span>
									{ui.copyLink}
									<small>{ui.shareScope}</small>
								</span>
							</button>
							<button
								disabled={pendingFiles.has(all[menu.id].remote)}
								onClick={() => files.toggle(library[menu.id])}
							>
								{downloads.has(all[menu.id].remote) ? (
									<DownloadedIcon aria-hidden="true" />
								) : (
									<Download />
								)}
								{pendingFiles.has(all[menu.id].remote)
									? ui.downloading
									: downloads.has(all[menu.id].remote)
										? ui.removeDownload
										: ui.download}
							</button>
							<button
								disabled={editing || all[menu.id].removed}
								onClick={() => openPlaylistDialog({ ids: [menu.id], choose: true })}
							>
								<ListPlus />
								{ui.add}
							</button>
							{list?.key && !list.readonly && menu.row != null && (
								<button
									disabled={editing}
									onClick={() =>
										changeList("remove", list, { song: menu.id, position: menu.row })
									}
								>
									<Trash2 />
									{ui.removeFromList}
								</button>
							)}
							{!all[menu.id].removed && (
								<button onClick={() => openAlbum(all[menu.id])}>
									<Disc3 />
									{ui.goToAlbum}
								</button>
							)}
							{!all[menu.id].removed &&
								all[menu.id].credits.map((person) =>
									person.artist && data.artistByKey.has(person.artistKey) && (
										<button
											key={person.artistKey}
											onClick={() => openArtist(person)}
										>
											<UsersRound />
											<span>
												{ui.goToArtist}
												<small>{person.artist}</small>
											</span>
										</button>
									),
								)}
						</div>
					)}
				</Transition>
				{draft && (
					<PlaylistDialog
						{...{ draft, lists, ui, quantity, format }}
						db={data}
						cover={(t) => <Cover n={t.cover} />}
						close={() => setDraft(null)}
						save={({ target, ids, name }) =>
							changeList(target ? "add" : "create", target, {
								song: target ? ids[0] : ids.length ? ids : undefined,
								name: target ? undefined : name,
								fromDialog: true,
							})
						}
					/>
				)}
				<PlaylistToast message={notice} {...{ deletion, ui, quantity }} />
			</SidebarLayout>
		</Catalog.Provider>
	);
}
createRoot(document.getElementById("root")).render(
	<LocaleProvider>
		<UpdatesProvider>
			<Session Player={App} />
		</UpdatesProvider>
	</LocaleProvider>,
);
