import {
	createContext,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { serverName } from "./charts.js";
import { useChart } from "./Charts";
import { artistAlbums, monogram } from "./artists.js";

const Images = createContext(null);

// One index per signed-in session. Fetch only the portraits in view via
// the authenticated cover route. No external image URLs reach the renderer.
export function ArtistImages({ load, mobile = false, offline, children }) {
	const [images, setImages] = useState(null);
	useEffect(() => {
		if (offline) return;
		let disposed = false;
		let loading = false;
		async function refresh() {
			if (loading || !navigator.onLine) return;
			loading = true;
			try {
				const entries = await load();
				if (!disposed) setImages(new Map(entries));
			} catch {
				// Artist art is optional. Keep the last good index on a bad connection.
			} finally {
				loading = false;
			}
		}
		refresh();
		window.addEventListener("online", refresh);
		const timer = setInterval(refresh, 6 * 60 * 60 * 1000);
		return () => {
			disposed = true;
			clearInterval(timer);
			window.removeEventListener("online", refresh);
		};
	}, [load, offline]);
	const value = useMemo(() => ({ images, mobile }), [images, mobile]);
	return <Images.Provider value={value}>{children}</Images.Provider>;
}

export function ArtistPortrait({ track, large = false }) {
	const { images, mobile } = useContext(Images);
	const art = images?.get(track.artistKey);
	const base = mobile ? "/cover?id=" : "sawnic://cover/?id=";
	const [failedLarge, setFailedLarge] = useState(null);
	const big = large && failedLarge !== art;
	const src =
		art && base + encodeURIComponent(art) + (big ? "&size=1024" : "&size=320");
	const [ready, setReady] = useState(null);
	const loaded = !!src && ready === src;
	return (
		<span
			aria-hidden="true"
			className={large ? "artistPhoto" : "art artistPortrait"}
			style={
				large && loaded
					? { "--artist-photo": 'url("' + src + '")', "--photo-opacity": 1 }
					: undefined
			}
		>
			{!loaded && <span>{monogram(track.artist)}</span>}
			{src && (
				<img
					key={src}
					alt=""
					decoding="async"
					loading={large ? "eager" : "lazy"}
					src={src}
					className={loaded ? "loaded" : ""}
					onLoad={() => setReady(src)}
					onError={() => {
						setReady(null);
						if (big) setFailedLarge(art);
					}}
				/>
			)}
		</span>
	);
}

export function ArtistProfile({
	track,
	ids,
	db,
	loadChart,
	server,
	renderPopular,
	ui,
	quantity,
	back,
	actions,
	renderAlbums,
}) {
	const tracks = db.library;
	const host = serverName(server);
	const chart = useChart(loadChart, db, ids);
	const albums = useMemo(() => artistAlbums(ids, tracks), [ids, tracks]);
	const rail = useRef(null);
	const [overflow, setOverflow] = useState(false);
	useEffect(() => {
		const el = rail.current;
		if (!el || back) return;
		const observer = new ResizeObserver(() =>
			setOverflow(el.scrollWidth > el.clientWidth + 1),
		);
		observer.observe(el);
		return () => observer.disconnect();
	}, [albums, back]);
	const slide = (dir) =>
		rail.current.scrollBy({
			left: dir * rail.current.clientWidth,
			behavior: "smooth",
		});
	return (
		<>
			<div className="artistHero">
				<ArtistPortrait track={track} large />
				{back}
				<div className="artistIntro">
					<h1>{track.artist}</h1>
					<div className="artistCounts">
						{[
							albums.length ? quantity("albumCount", albums.length) : "",
							quantity("trackCount", ids.length),
							chart ? quantity("playCount", chart.total) : "",
						]
							.filter(Boolean)
							.join(" · ")}
					</div>
					{actions}
				</div>
			</div>
			{!!chart?.ids.length && (
				<div className="artistPopular">
					<h2>{host ? ui.popularOn.replace("{server}", host) : ui.popular}</h2>
					{renderPopular(chart)}
				</div>
			)}
			{!!albums.length && (
				<div className="artistAlbums">
					<div className="artistSection">
						<h2>{ui.albums}</h2>
						{overflow && (
							<div className="row">
								<button
									className="icon round"
									aria-label={ui.scrollBack}
									onClick={() => slide(-1)}
								>
									<ChevronLeft size={18} />
								</button>
								<button
									className="icon round"
									aria-label={ui.scrollForward}
									onClick={() => slide(1)}
								>
									<ChevronRight size={18} />
								</button>
							</div>
						)}
					</div>
					<div className="shelf" ref={rail}>
						{renderAlbums(albums)}
					</div>
				</div>
			)}
			<h2 className="artistSongs">{ui.songs}</h2>
		</>
	);
}
