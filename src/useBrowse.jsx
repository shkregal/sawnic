import { SelectField } from "./SelectField";
import { useMemo, useState } from "react";
import {
	HardDrive,
	ListFilter,
	ArrowUpNarrowWide,
	ArrowDownWideNarrow,
	CalendarDays,
	Tags,
	Search,
} from "lucide-react";
import { usePreference } from "./usePreference";
import { useLocale } from "./locale";
import { browseIndex, browseRows, orders, descending } from "./browse.js";

function Picker({ icon: Icon, label, options, value, onChange }) {
	return (
		<label>
			<Icon size={17} aria-hidden="true" />
			<SelectField
				value={value}
				aria-label={label}
				onChange={(e) => onChange(e.target.value)}
			>
				<button type="button">
					<selectedcontent />
				</button>
				{options.map(([id, text]) => (
					<option key={id} value={id}>
						<span>{text}</span>
					</option>
				))}
			</SelectField>
		</label>
	);
}
export function useBrowse(data, page, ids, reset, downloads) {
	const { ui } = useLocale();
	const [prefs, save] = usePreference("sectionSort", []);
	const [filters, setFilters] = useState({});
	const playlist = page.startsWith("list/");
	const options = playlist ? orders.list : orders[page];
	const saved = prefs.find((p) => p?.page === page);
	const order = options?.includes(saved?.order) ? saved.order : options?.[0];
	const reverse = !!saved?.reverse;
	const {
		search = "",
		genre = "",
		days = 0,
		downloaded = false,
	} = filters[page] || {};
	const index = useMemo(
		() => (options && ids ? browseIndex(data, page, ids) : null),
		[data, page, ids, options],
	);
	const tracks = playlist || page === "songs" || page === "fav";
	const sorted = useMemo(
		() =>
			index ? browseRows(index, { order, reverse, search, genre, days }) : null,
		[index, order, reverse, search, genre, days],
	);
	const result = useMemo(
		() =>
			downloaded && tracks
				? sorted?.filter(({ id }) => downloads.has(data.library[id].remote))
				: sorted,
		[sorted, downloaded, tracks, downloads, data],
	);
	const visible = useMemo(() => result?.map((r) => r.id), [result]);
	if (!result) return {};
	const sort = (order, reverse) => {
		save([...prefs.filter((p) => p?.page !== page), { page, order, reverse }]);
		reset();
	};
	function filter(patch) {
		setFilters({ ...filters, [page]: { ...filters[page], ...patch } });
		reset();
	}
	const down = descending(order) !== reverse,
		Direction = down ? ArrowDownWideNarrow : ArrowUpNarrowWide;
	const label = down ? ui.sortAsc : ui.sortDesc;
	const placeholder = playlist
		? ui.searchPlaylist
		: page === "artists"
			? ui.searchArtists
			: page === "new"
				? ui.searchAlbums
				: ui.searchTracks;
	return {
		ids: visible,
		rows: result,
		controls: (
			<div className="albumFilters browseFilters">
				<Picker
					icon={ListFilter}
					label={ui.sortBy}
					options={options.map((id) => [id, ui[id]])}
					value={order}
					onChange={(o) => sort(o, false)}
				/>
				<button
					className="icon"
					title={label}
					aria-label={label}
					onClick={() => sort(order, !reverse)}
				>
					<Direction size={18} />
				</button>
				{tracks && (
					<button
						className="icon downloadedFilter"
						aria-label={ui.onlyDownloaded}
						title={ui.onlyDownloaded}
						aria-pressed={downloaded}
						onClick={() => filter({ downloaded: !downloaded })}
					>
						<HardDrive size={18} />
					</button>
				)}
				{page === "new" && (
					<>
						<Picker
							icon={CalendarDays}
							label={ui.dateRange}
							options={[
								[0, ui.allTime],
								[7, ui.week],
								[30, ui.month],
								[90, ui.quarter],
								[365, ui.lastYear],
							]}
							value={days}
							onChange={(v) => filter({ days: Number(v) })}
						/>
						<Picker
							icon={Tags}
							label={ui.genres}
							options={[["", ui.allGenres], ...index.genres.map((g) => [g, g])]}
							value={genre}
							onChange={(genre) => filter({ genre })}
						/>
					</>
				)}
				<label>
					<Search size={16} />
					<input
						aria-label={placeholder}
						placeholder={placeholder}
						type="search"
						value={search}
						onChange={(e) => filter({ search: e.target.value })}
					/>
				</label>
			</div>
		),
	};
}
