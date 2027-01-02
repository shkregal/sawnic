import { useRef, useState } from "react";
import { ChevronRight, Play } from "lucide-react";
import { ArtistPortrait } from "./Artist";
import { PageEnd, TrackWindow } from "./TrackWindow";
import { trackBatch } from "./trackRange.js";

const kinds = ["all", "songs", "artists", "albums", "playlists"];

export function SearchResults({
	ui, quantity, results, db, lists, cover, open, onPlay, tracks, tools, reset, trackIds = results.songs, previewCount = 4,
}) {
	const [filter, setFilter] = useState("all");
	const [limit, setLimit] = useState(trackBatch);
	const bar = useRef(null);
	const { best, songs } = results;
	const visible = filter === "songs" ? trackIds : results[filter];
	const overview = filter === "all";
	function choose(kind) {
		setFilter(kind);
		setLimit(trackBatch);
		reset();
		const row = bar.current;
		const button = row.children[kinds.indexOf(kind)];
		row.scrollLeft = button.offsetLeft - (row.clientWidth - button.offsetWidth) / 2;
	}
	function card(kind, id, featured = false) {
		const artist = kind === "artists" && db.artistByKey.get(id);
		const list = kind === "playlists" && lists[id];
		const song = kind === "songs";
		const t = !artist && !list && db.library[id];
		const title = artist ? artist.artist : list ? list.title : song ? t.name : t.album;
		const description = artist ? ui.searchArtist
			: list ? quantity("trackCount", list.count ?? list.ids?.length ?? list.items?.length ?? 0)
			: song ? t.artist : t.albumArtist || t.artist;
		const artwork = list
			? { cover: list.cover || db.library[list.ids?.[0] ?? db.toIds(list.items?.slice(0, 1) ?? [])[0]]?.cover }
			: t;
		return (
			<div className={featured ? "bestCard" : "resultTile"} key={id}>
				<button className="resultLink" title={title} onClick={() => open(kind, id)}>
					{artist ? <ArtistPortrait track={artist} /> : cover(artwork)}
					<span className="resultLabel">
						<strong>{title}</strong>
						{(featured || !artist) && (
							<small>
								{featured && !artist && (
									(song ? ui.searchSong : list ? ui.searchPlaylistType : ui.searchAlbum) + " · "
								)}
								{description}
							</small>
						)}
					</span>
					{featured && list && <ChevronRight className="resultChevron" />}
				</button>
				{featured && !list && (
					<button className="bestPlay" aria-label={ui.play + " " + title}
						onClick={() => onPlay(kind, id)}>
						<Play size={21} fill="currentColor" />
					</button>
				)}
			</div>
		);
	}
	function heading(kind, more) {
		return (
			<div className="searchHeading">
				<h2>{ui[kind]}</h2>
				{more && (
					<button onClick={() => choose(kind)}>
						{ui.showAll}<ChevronRight size={16} />
					</button>
				)}
			</div>
		);
	}
	function group(kind) {
		const ids = results[kind];
		if (!ids.length || (overview && ids.length === 1 && kind === best.kind)) return null;
		const max = overview ? 6 : limit;
		return (
			<div className="searchGroup" key={kind}>
				{overview && heading(kind, ids.length > max)}
				<div className={overview ? "resultGrid previewGrid" : "resultGrid"}>
					{ids.slice(0, max).map((id) => card(kind, id))}
				</div>
				{!overview && ids.length > max && <PageEnd limit={limit} setLimit={setLimit} />}
			</div>
		);
	}
	return (
		<div className="searchResults">
			<div ref={bar} className="searchTypes" role="group" aria-label={ui.searchResults}>
				{kinds.map((kind) => (
					<button key={kind} aria-pressed={kind === filter} onClick={() => choose(kind)}>
						{kind === "all" ? ui.searchAll : ui[kind]}
					</button>
				))}
			</div>
			{filter === "songs" && tools}
			{(!best || (!overview && !visible.length)) ? (
				<p role="status">{ui.noResults}</p>
			) : overview ? (
				<>
					<div className={"searchSummary" + (songs.length ? "" : " singleResult")}>
						<div className="searchBest">
							<div className="searchHeading"><h2>{ui.bestMatch}</h2></div>
							{card(best.kind, best.id, true)}
						</div>
						{!!songs.length && (
							<div className="songPreview">
								{heading("songs", songs.length > previewCount)}
								{tracks(0, Math.min(previewCount, songs.length), true)}
							</div>
						)}
					</div>
					{group("artists")}
					{group("albums")}
					{group("playlists")}
				</>
			) : filter === "songs" ? (
				<TrackWindow count={trackIds.length}>{tracks}</TrackWindow>
			) : group(filter)}
		</div>
	);
}
