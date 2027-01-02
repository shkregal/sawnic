import { ChevronRight, History, X } from "lucide-react";
import { useState } from "react";
import { rememberQuery } from "./search.js";

function recent(profile) {
	try {
		const items = JSON.parse(localStorage.getItem("sawn.search." + profile));
		if (Array.isArray(items))
			return items.filter((item) => typeof item === "string" && item.trim()).slice(0, 5);
	} catch {}
	return [];
}

function store(profile, items) {
	try {
		const key = "sawn.search." + profile;
		if (items.length) localStorage.setItem(key, JSON.stringify(items));
		else localStorage.removeItem(key);
	} catch {}
}

export function recordSearch(profile, query) {
	if (query.trim()) store(profile, rememberQuery(recent(profile), query));
}

export function SearchStart({ profile, ui, onSearch, genres, openGenre, cover, children }) {
	const [items, setItems] = useState(() => recent(profile));
	function update(next) {
		setItems(next);
		store(profile, next);
	}
	const categories = genres.filter((t) => t.genre);
	return (
		<div className="searchStart">
			{!!items.length && (
				<section>
					<div className="searchHeading">
						<h2>{ui.recentSearches}</h2>
						<button onClick={() => update([])}>{ui.clear}</button>
					</div>
					<div className="searchChips">
						{items.map((item) => (
							<div key={item}>
								<button title={item} onClick={() => {
									recordSearch(profile, item);
									onSearch(item);
								}}>
									<History size={16} aria-hidden="true" />
									<span>{item}</span>
								</button>
								<button aria-label={ui.removeSearch + " " + item}
									onClick={() => update(items.filter((q) => q !== item))}>
									<X size={15} />
								</button>
							</div>
						))}
					</div>
				</section>
			)}
			{!!categories.length && (
				<section>
					<div className="searchHeading">
						<h2>{ui.genres}</h2>
						{genres.length > 8 && (
							<button onClick={() => openGenre()}>{ui.showAll}<ChevronRight size={16} /></button>
						)}
					</div>
					<div className="searchGenres">
						{categories.slice(0, 8).map((t) => (
							<button key={t.id} title={t.genre} onClick={() => openGenre(t)}>
								<strong>{t.genre}</strong>
								{cover(t)}
							</button>
						))}
					</div>
				</section>
			)}
			{children}
		</div>
	);
}
