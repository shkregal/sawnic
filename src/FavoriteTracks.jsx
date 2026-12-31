import { Credits, SongTarget } from "./Credits";
import { trackTime } from "./playback.js";
import { useLayoutEffect, useRef, useState } from "react";
import { Ellipsis, Pause, Play } from "lucide-react";

export function Levels() {
	return (
		<span className="equalizer">
			<i />
			<i />
			<i />
			<i />
		</span>
	);
}

const perGroup = 3;

export function PlayIndicator({ running }) {
	const Glyph = running ? Pause : Play;
	return (
		<span className="favoriteAction" aria-hidden="true">
			{running && <Levels />}
			<Glyph size={16} fill="currentColor" />
		</span>
	);
}

export function FavoriteTracks({
	ids,
	tracks,
	playingId,
	openArtist,
	cover,
	badge,
	select,
	doubleClick,
	menu,
	dragSource,
	format,
	pageRef,
}) {
	const rail = useRef(null);
	const [page, setPage] = useState(0);
	const groups = [ids.slice(0, perGroup)];
	if (ids.length > perGroup) groups.push(ids.slice(perGroup, perGroup * 2));

	// Home remounts on Back. A background sync may have removed page two.
	useLayoutEffect(() => {
		if (!pageRef) return;
		const index = Math.min(pageRef.current, groups.length - 1);
		pageRef.current = index;
		setPage(index);
		rail.current.scrollLeft = index * rail.current.clientWidth;
	}, [pageRef, groups.length]);

	function onScroll({ currentTarget }) {
		if (!currentTarget.clientWidth) return;
		const index =
			currentTarget.scrollLeft >= currentTarget.clientWidth / 2 ? 1 : 0;
		pageRef.current = index;
		setPage(index);
	}

	return (
		<>
			<div
				className="favoriteGroups"
				ref={rail}
				onScroll={pageRef ? onScroll : undefined}
			>
				{groups.map((group, column) => (
					<div key={column} className="favoriteGroup">
						{group.map((id, i) => {
							const t = tracks[id];
							const running = id === playingId;
							const name = t.name + " · " + t.artist;
							return (
								<div
									className="favoriteRow"
									{...dragSource?.(id)}
									key={id}
									onContextMenu={(e) => menu(e, id)}
								>
									<SongTarget
										doubleClick={doubleClick}
										className={running ? "favoritePlay active" : "favoritePlay"}
										label={format(running ? "pauseItem" : "playItem", { name })}
										select={() => select(id, column * perGroup + i)}
									>
										<PlayIndicator running={running} />
										{cover(t)}
										<span className="meta">
											<strong>{t.name}</strong>
											<small>
												{badge(t)}
												<Credits track={t} open={openArtist} />
											</small>
										</span>
										<span className="favoriteTime">
											{t.seconds > 0 ? trackTime(t.seconds) : "—"}
										</span>
									</SongTarget>
									<button
										type="button"
										className="icon"
										aria-label={format("trackMenu", { name })}
										onClick={(e) => menu(e, id)}
									>
										<Ellipsis size={20} />
									</button>
								</div>
							);
						})}
					</div>
				))}
			</div>
			{pageRef && groups.length > 1 && (
				<div className="favoritePages">
					{groups.map((_, i) => (
						<button
							key={i}
							type="button"
							aria-current={page === i}
							aria-label={format("favoritePage", { page: i + 1 })}
							onClick={() =>
								rail.current.scrollTo({
									left: rail.current.clientWidth * i,
									behavior: matchMedia("(prefers-reduced-motion: reduce)")
										.matches
										? "instant"
										: "smooth",
								})
							}
						/>
					))}
				</div>
			)}
		</>
	);
}
