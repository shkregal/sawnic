import { SearchStart, recordSearch } from "../src/SearchStart";
import { searchTracks, searchLibrary } from "../src/search.js";
import { SearchResults } from "../src/SearchResults";
import { MixControls } from "../src/MixControls";
import { MoodPicker } from "../src/MoodPicker";
import { SelectField } from "../src/SelectField";
import { PageEnd, TrackWindow } from "../src/TrackWindow";
import { trackBatch } from "../src/trackRange.js";
import { ArtistProfile } from "../src/Artist";
import { ChartStatus } from "../src/Charts";
import { useMemo, useState } from "react";
import {
	ArrowDown,
	ArrowUp,
	Check,
	ChevronDown,
	ListFilter,
	Play,
	RefreshCw,
	ListPlus,
	Search,
	Shuffle,
	X,
} from "lucide-react";
import {
	browseIndex,
	browseResults,
	browseRows,
	descending,
	orders,
} from "../src/browse.js";
import { albumIndex, albumOrders, albumResults } from "../src/albums.js";
import { usePreference } from "../src/usePreference";
import { DownloadButton } from "../src/DownloadButton";
import { Transition } from "../src/Transition";

const ranges = [
	[0, "allTime"],
	[7, "week"],
	[30, "month"],
	[90, "quarter"],
	[365, "lastYear"],
];
const trackOrders = (first) => [
	first,
	...orders.songs.slice(1).filter((key) => key !== first),
];
const choices = {
	...orders,
	albums: albumOrders,
	top: trackOrders("top"),
	recent: trackOrders("recent"),
	group: orders.songs,
};

export function Collection({
	page,
	searchStart,
	artistBack,
	loadChart,
	server,
	charts,
	source,
	refreshRadio,
	mixControls,
	radioBusy,
	saveRadio,
	grid,
	db,
	likedAlbums,
	recent,
	ui,
	quantity,
	play,
	files,
	notify,
	limit,
	setLimit,
	scroll,
	tiles,
	rows,
	sorting,
	setSorting,
}) {
	const section = page.listKey ? "list" : page.key;
	const albums = section === "albums";
	const options = grid && section === "recent" ? null : choices[section];
	const [sort, saveSort] = usePreference(
		"mobileSort." + JSON.stringify([section, page.listKey || page.kind]),
		{},
	);
	const order = options?.includes(sort?.order) ? sort.order : options?.[0];
	const reverse = !!sort?.reverse;
	const [downloaded, setDownloaded] = useState(false);
	const [search, setSearch] = useState("");
	const results = useMemo(
		() => searchStart ? searchLibrary(db, searchStart.lists, search) : null,
		[db, searchStart?.lists, search],
	);
	function submitSearch() {
		if (results?.best) recordSearch(searchStart.profile, search);
	}
	const [genre, setGenre] = useState("");
	const [days, setDays] = useState(0);
	const [seed, setSeed] = useState(0);
	const index = useMemo(
		() =>
			albums
				? albumIndex(db)
				: options
					? browseIndex(db, section, source)
					: null,
		[db, section, source, albums, options],
	);
	const random = useMemo(
		() =>
			order === "random"
				? new Map(source.map((id) => [id, Math.random()]))
				: null,
		[source, order, seed],
	);
	// Keep the occurrence of each duplicate through every filter and sort.
	const listRows = useMemo(() => {
		if (section !== "list") return null;
		const rows = browseRows(index, { order, reverse, search, days, genre });
		return downloaded ? rows.filter(({ id }) => files.saved.has(db.library[id].remote)) : rows;
	}, [section, index, order, reverse, search, days, genre, downloaded, db, files.saved]);
	const sorted = useMemo(() => {
		if (searchStart) return results?.songs ?? [];
		if (listRows) return listRows.map((row) => row.id);
		if (albums) {
			const result = albumResults(
				{ ...db, starredAlbums: likedAlbums },
				index,
				{ order, search, genre, ascending: reverse },
				recent,
				random,
			);
			return reverse && order !== "releaseYear" ? result.reverse() : result;
		}
		if (index)
			return browseResults(index, { order, reverse, search, days, genre });
		return searchTracks(db.library, source, search);
	}, [
		source,
		searchStart,
		results,
		db,
		albums,
		index,
		search,
		genre,
		days,
		order,
		reverse,
		recent,
		random,
		likedAlbums,
		listRows,
	]);

	const ids = useMemo(
		() =>
			downloaded && !grid && !listRows
				? sorted.filter((id) => files.saved.has(db.library[id].remote))
				: sorted,
		[sorted, downloaded, grid, db, files.saved, listRows],
	);
	function toggleDownloaded() {
		setDownloaded(!downloaded);
		reset();
	}
	// The play queue follows search and sort. The offline snapshot always uses
	// the original, complete collection, including duplicate playlist entries.
	let batch;
	if (!grid && (source.length || page.listKey || section === "fav")) {
		if (page.listKey)
			batch = files.playlist({
				ids: source,
				title: page.title,
				key: page.listKey,
			});
		else if (page.kind)
			batch = files.collection(page.kind, source, page.groupId);
		else if (["fav", "top", "recent"].includes(section))
			batch = files.collection(section, source);
	}
	function reset() {
		setLimit(trackBatch);
		if (artistBack)
			scroll.current.querySelector(".artistSongs")?.scrollIntoView();
		else scroll.current.scrollTop = 0;
	}
	function choose(value) {
		saveSort({ order: value, reverse: false });
		if (value === "random") setSeed((n) => n + 1);
		setSorting(false);
		reset();
	}
	const down =
		(descending(order) || order === "recent" || order === "new") !== reverse;
	const Direction = down ? ArrowDown : ArrowUp;
	const sortLabel = albums ? ui.albumFilter : ui.sortBy;
	const label = (value) =>
		value === "byName" && !grid ? ui.albumTitleSort : ui[value];
	const placeholder = grid
		? section === "artists"
			? ui.searchArtists
			: ui.searchAlbums
		: ui.searchCollection;
	const count = quantity("trackCount", ids.length);
	const download = (
		<>
			{batch && (
				<DownloadButton
					key={batch.key}
					compact
					size={22}
					className="collectionDownload"
					batch={batch}
					ui={ui}
					notify={notify}
				/>
			)}
			{batch?.working && !batch.syncable && (
				<small role="status">{files.waiting || batch.label}</small>
			)}
		</>
	);
	if (charts && !source.length) return <ChartStatus state={charts} ui={ui} />;
	const playback = !grid && (
		<>
			<button
				className="icon collectionShuffle"
				disabled={!ids.length}
				aria-label={ui.shuffleMix}
				onClick={() => { submitSearch(); play(ids, null); }}
			>
				<Shuffle size={22} />
			</button>
			<button
				className="icon albumPlay"
				aria-label={ui.play}
				disabled={!ids.length}
				onClick={() => { submitSearch(); play(ids); }}
			>
				<Play />
			</button>
		</>
	);
	const downloadFilter = !grid && (
		<button
			className="icon downloadedFilter"
			aria-label={ui.onlyDownloaded}
			title={ui.onlyDownloaded}
			aria-pressed={downloaded}
			onClick={() => {
				if (!downloaded) notify(ui.onlyDownloaded);
				toggleDownloaded();
			}}
		>
			<ListFilter size={20} />
		</button>
	);
	const find = (
		<div className="collectionFind">
			<label className="search collectionSearch">
				<Search size={19} />
				<input
					type="search"
					placeholder={placeholder}
					aria-label={placeholder}
					value={search}
					enterKeyHint="search"
					onKeyDown={(e) => {
						if (searchStart && e.key === "Enter" && !e.nativeEvent.isComposing) {
							submitSearch();
							e.currentTarget.blur();
						}
					}}
					onChange={(e) => {
						setSearch(e.target.value);
						if (searchStart && !e.target.value.trim()) setDownloaded(false);
						reset();
					}}
				/>
			</label>
			{!searchStart && downloadFilter}
		</div>
	);
	if (searchStart) {
		const { profile, openGenre, cover, lists, open, children } = searchStart;
		return (
			<>
				{find}
				{results ? (
					<SearchResults
						{...{ ui, db, quantity, results, cover, lists, reset }}
						trackIds={ids}
						previewCount={3}
						tools={
							<div className="collectionTools">
								<small>{quantity("trackCount", ids.length)}</small>
								{downloadFilter}
								{playback}
							</div>
						}
						tracks={(start, end, preview) =>
							rows(preview ? results.songs : ids, end, false, undefined, start, null, submitSearch)}
						open={(type, id) => { submitSearch(); open(type, id); }}
						onPlay={(type, id) => {
							submitSearch();
							if (type === "songs") play(results.songs, results.songs.indexOf(id));
							else play(type === "artists" ? db.artistTracks(id) : db.group(id));
						}}
					/>
				) : (
					<SearchStart {...{ profile, openGenre, cover, ui }} genres={db.genres}
						onSearch={(text) => { setSearch(text); reset(); }}>
						{children}
					</SearchStart>
				)}
			</>
		);
	}
	return (
		<>
			{artistBack ? (
				<ArtistProfile
					track={db.artistByKey.get(page.groupId)}
					ids={source}
					db={db}
					loadChart={loadChart}
					server={server}
					renderPopular={(c) => rows(c.ids, 5, false, c.counts)}
					ui={ui}
					quantity={quantity}
					back={artistBack}
					actions={
						<div className="row artistActions">
							{download}
							{playback}
						</div>
					}
					renderAlbums={(albums) => tiles(albums, false, true)}
				/>
			) : (
				!grid &&
				(!!source.length || batch?.syncable) &&
				!charts && (
					<div className="collectionInfo">
						<small>{count}</small>
						{download}
						{mixControls && <MixControls mobile ui={ui} {...mixControls} />}
						{page.kind === "radio" && (
							<>
								<button className="icon radioRefresh" aria-label={ui.refreshRadio}
									disabled={radioBusy} onClick={refreshRadio}>
									<RefreshCw size={19} className={radioBusy ? "spin" : ""} />
								</button>
								<button className="icon" aria-label={ui.saveRadio} onClick={saveRadio}>
									<ListPlus size={22} />
								</button>
							</>
						)}
					</div>
				)
			)}
			{mixControls && <MoodPicker ui={ui} {...mixControls} />}
			{(options || !grid) && (
				<div className="collectionTools">
					{options && (
						<>
							{order !== "random" && (
								<button
									className="icon sortDirection"
									aria-label={down ? ui.sortAsc : ui.sortDesc}
									onClick={() => {
										saveSort({ order, reverse: !reverse });
										reset();
									}}
								>
									<Direction size={20} />
								</button>
							)}
							<button
								className="sortChoice"
								aria-label={sortLabel + " · " + label(order)}
								aria-expanded={sorting}
								aria-haspopup="dialog"
								onClick={() => setSorting(true)}
							>
								{order === "random" && <ListFilter size={18} />}
								<span>
									{order === "favoriteOrder" ? ui.favoritesShort : label(order)}
								</span>
								<ChevronDown size={16} />
							</button>
						</>
					)}
					{charts && (
						<small>{quantity("trackCount", ids.length)}</small>
					)}
					{!artistBack && playback}
				</div>
			)}
			{(section === "new" || order === "byGenre") && (
				<div className="collectionFilters">
					{section === "new" && (
						<SelectField
							aria-label={ui.dateRange}
							value={days}
							onChange={(e) => {
								setDays(Number(e.target.value));
								reset();
							}}
						>
							{ranges.map(([day, name]) => (
								<option key={day} value={day}>
									{ui[name]}
								</option>
							))}
						</SelectField>
					)}
					<SelectField
						aria-label={ui.genres}
						value={genre}
						onChange={(e) => {
							setGenre(e.target.value);
							reset();
						}}
					>
						<option value="">{ui.allGenres}</option>
						{index.genres.map((name) => (
							<option key={name}>{name}</option>
						))}
					</SelectField>
				</div>
			)}
			{find}
			{!ids.length ? (
				<p>
					{section === "recent" && !source.length
						? ui.historyEmpty
						: section === "fav" && !source.length
							? ui.emptyFavorites
							: page.listKey && !source.length
								? page.readonly ? ui.playlistEmpty : ui.playlistHint
								: ui.noResults}
				</p>
			) : grid ? (
				<div className="grid">
					{tiles(ids.slice(0, limit), section === "artists")}
				</div>
			) : (
				<TrackWindow count={ids.length}>
					{(start, end) => rows(ids, end, false, charts?.chart?.counts, start, listRows)}
				</TrackWindow>
			)}
			{grid && ids.length > limit && (
				<PageEnd limit={limit} setLimit={setLimit} />
			)}
			<Transition>
				{sorting && options && (
					<div className="shade" onClick={() => setSorting(false)}>
						<section
							className="sortSheet"
							role="dialog"
							aria-modal="true"
							aria-label={sortLabel}
							onClick={(event) => event.stopPropagation()}
						>
							<div className="row">
								<h2>{sortLabel}</h2>
								<button
									className="icon"
									aria-label={ui.close}
									onClick={() => setSorting(false)}
								>
									<X />
								</button>
							</div>
							{!grid && (
								<button
									className="sortOption"
									aria-pressed={downloaded}
									onClick={() => {
										toggleDownloaded();
										setSorting(false);
									}}
								>
									{ui.onlyDownloaded}
									{downloaded && <Check size={20} />}
								</button>
							)}
							{options.map((value) => (
								<button
									key={value}
									className="sortOption"
									aria-pressed={order === value}
									onClick={() => choose(value)}
								>
									{label(value)}
									{order === value && <Check size={20} />}
								</button>
							))}
						</section>
					</div>
				)}
			</Transition>
		</>
	);
}
