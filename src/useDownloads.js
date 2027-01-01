import { useEffect, useReducer, useRef, useState } from "react";
import {
	automaticTracks, favoritesKey, refreshSubscriptions, setAutomatic, updatedPlaylist,
} from "./offlineSync.js";

function storageKey(account) {
	return account
		? "sawn.offline." + JSON.stringify([account.server, account.user])
		: null;
}
function read(key) {
	try {
		return JSON.parse(localStorage.getItem(key)) || {};
	} catch {
		return {};
	}
}

// Preserve the order and duplicates in saved playlists, but show only available copies offline.
export function offlineLibrary(account, data) {
	if (!data.offline) return data;
	const snapshot = read(storageKey(account));
	const ids = new Set(data.tracks.map((t) => t.remote));
	const playlists = (snapshot.lists || [])
		// Albums saved by older Android builds only have the prefixed key.
		.filter((l) => !l.kind && !String(l.key).startsWith("sawnic-album:"))
		.map((l) => {
			const items = l.items.filter((id) => ids.has(id));
			return { ...l, items, count: items.length, readonly: true };
		})
		.filter((l) => l.count);
	return { ...data, playlists, favIds: snapshot.likes };
}

export function batchStatus(list, library, saved, jobs, previous, transfer) {
	const items = list.ids.map((id) => library[id].remote);
	const distinct = new Set(items);
	const unique = [...distinct];
	const count = unique.filter((id) => saved.has(id)).length;
	const working = unique.some((id) => jobs.has(id));
	const partial =
		transfer && distinct.has(transfer.id) && !saved.has(transfer.id)
			? transfer.fraction
			: 0;
	const progress =
		working && unique.length ? (count + partial) / unique.length : 0;
	// Artist rankings and generated mixes can change order between visits.
	// Playlist snapshots must preserve their exact order and duplicates.
	const done =
		!!previous &&
		count === unique.length &&
		(list.kind
			? previous.items.length === unique.length &&
				previous.items.every((id) => distinct.has(id))
			: previous.title === list.title &&
				previous.items.length === items.length &&
				previous.items.every((id, i) => items[i] === id));
	return { items, unique, count, working, done, progress };
}

export function removableTracks(settings, ids, kind, previous) {
	const keep = new Set(settings.individual);
	if (kind !== "fav") for (const id of settings.likes || []) keep.add(id);
	for (const list of settings.lists || []) {
		if (list === previous) continue;
		for (const id of list.items) keep.add(id);
	}
	return ids.filter((id) => !keep.has(id));
}

export function nextTransfer(waiting, blocked) {
	if (!blocked) return waiting.entries().next().value;
	// Removing a local copy never needs a network connection.
	for (const job of waiting) if (job[1] === "remove") return job;
}

export function automaticDownloads(likes, ignored, saved) {
	const skip = new Set(ignored);
	return likes.filter((id) => !skip.has(id) && !saved.has(id));
}

// Forget a deleted playlist without removing its files or other saved collections.
export function withoutPlaylist(settings, key) {
	const lists = settings.lists?.filter((l) => l.kind || l.key !== key);
	if (!lists || lists.length === settings.lists.length) return settings;
	return { ...settings, lists };
}

export function renamedPlaylist(settings, key, title) {
	const previous = settings.lists?.find((l) => !l.kind && l.key === key);
	if (!previous || previous.title === title) return settings;
	return {
		...settings,
		lists: settings.lists.map((l) => (l === previous ? { ...l, title } : l)),
	};
}

export function clearedSettings(settings) {
	// Only future additions should be queued after an explicit wipe.
	return {
		...settings,
		lists: (settings.lists || []).filter((list) => list.auto && !list.kind),
		individual: [],
		ignored: [
			...new Set([...(settings.ignored || []), ...automaticTracks(settings)]),
		],
	};
}

export function useDownloads(account, library, fav, ui, notify, api) {
	const key = storageKey(account);
	const blockedHint = api.mobileDownloads ? ui.waitNetwork : ui.wifiNeeded;
	const queue = useRef(null);
	const [saved, setSaved] = useState(new Set());
	const [jobs, setJobs] = useState(new Set());
	const [transfer, setTransfer] = useState(null);
	const [revision, changed] = useReducer((n) => n + 1, 0);
	const auto = queue.current?.key === key && !!queue.current?.settings.auto;
	const [ready, setReady] = useState(false);
	const [clearing, setClearing] = useState(false);
	const blocked = useRef(false);
	blocked.current = !!api.blocked;
	function persist(state) {
		try {
			localStorage.setItem(state.key, JSON.stringify(state.settings));
		} catch {
			notify(ui.storageError);
			return false;
		}
		return true;
	}
	function updateSnapshot(update, ...args) {
		const state = queue.current;
		if (!state || state.key !== key || state.clearing) return false;
		const next = update(state.settings, ...args);
		if (next === state.settings) return false;
		if (!persist({ ...state, settings: next })) return false;
		state.settings = next;
		changed();
		return true;
	}
	// Native jobs own their queue across WebView pauses and process restarts.
	// Only read progress while a batch is pending and the UI is visible.
	async function background(state, kind, ids, userInitiated = false) {
		const result = await api.background({
			kind,
			ids,
			userInitiated,
			revision: state.revision,
		});
		if (queue.current !== state || !result || result.revision < state.revision)
			return;
		state.revision = result.revision;
		state.saved = new Set(result.saved);
		setSaved(state.saved);
		setJobs(new Set(result.pending));
		if (result.failed) notify(ui.downloadFailed);
		else if (kind === "remove") notify(ui.downloadRemoved);
	}
	const watching = !!api.background && ready && jobs.size > 0;
	useEffect(() => {
		const state = queue.current;
		if (!watching || !state || state.clearing) return;
		const refresh = () => {
			if (document.hidden || state.reading || state.clearing) return;
			state.reading = true;
			background(state, "status")
				.catch(() => {})
				.finally(() => {
					state.reading = false;
				});
		};
		const timer = setInterval(refresh, 800);
		document.addEventListener("visibilitychange", refresh);
		return () => {
			clearInterval(timer);
			document.removeEventListener("visibilitychange", refresh);
		};
	}, [key, watching]);
	useEffect(() => {
		setReady(false);
		setClearing(false);
		setJobs(new Set());
		setTransfer(null);
		setSaved(new Set());
		if (!key) return;
		const settings = read(key);
		const state = {
			key,
			settings,
			checked: new Map(),
			waiting: new Map(),
			active: new Set(),
			saved: new Set(),
			failed: false,
		};
		queue.current = state;
		const initial = api.background
			? background(state, "status")
			: api.list().then((ids) => {
					state.saved = new Set(ids);
				});
		initial
			.then(() => {
				if (queue.current !== state) return;
				state.initialized = true;
				setSaved(state.saved);
				setReady(true);
			})
			.catch(() => notify(ui.downloadFailed));
		return () => {
			queue.current = null;
		};
	}, [key]);

	async function drain(state) {
		if (state.running) return;
		state.running = true;
		while (queue.current === state && state.waiting.size) {
			const entry = nextTransfer(state.waiting, blocked.current);
			if (!entry) break;
			const [id, kind] = entry;
			state.waiting.delete(id);
			state.active.add(id);
			const save = kind !== "remove";
			try {
				await api.change(id, save, (fraction) => {
					if (queue.current === state && !state.clearing)
						setTransfer({ id, fraction });
				});
				if (queue.current !== state) return;
				if (state.clearing) break;
				if (save) state.saved.add(id);
				else state.saved.delete(id);
				setSaved(new Set(state.saved));
				if (!save && !state.waiting.size) notify(ui.downloadRemoved);
			} catch {
				if (state.clearing) break;
				state.failed = true;
			}
			state.active.delete(id);
			if (queue.current === state) {
				setTransfer(null);
				setJobs(new Set(state.waiting.keys()));
			}
		}
		state.running = false;
		if (queue.current === state && state.failed) notify(ui.downloadFailed);
		state.failed = false;
	}
	function enqueue(ids, kind, userInitiated = false) {
		const state = queue.current;
		if (!state || !ready || state.clearing) return;
		if (api.background) {
			background(state, kind, ids, userInitiated).catch(() => notify(ui.downloadFailed));
			return;
		}
		for (const id of ids) {
			if (state.active.has(id)) {
				// Stop-and-remove can be requested while a desktop transfer finishes.
				if (kind === "remove") state.waiting.set(id, "remove");
				continue;
			}
			if (state.saved.has(id) === (kind !== "remove")) continue;
			if (kind === "auto" && state.waiting.has(id)) continue;
			state.waiting.set(id, kind);
		}
		setJobs(new Set([...state.waiting.keys(), ...state.active]));
		drain(state);
	}
	useEffect(() => {
		const state = queue.current;
		if (!ready || !state?.initialized || state.key !== key || state.clearing) return;
		const settings = state.settings;
		// The offline view contains only available files, never the full membership.
		if (!api.offline) settings.likes = fav.map((i) => library[i].remote);
		const wanted = automaticTracks(settings);
		settings.ignored = (settings.ignored || []).filter((id) => wanted.has(id));
		persist(state);
		// A playlist may contain tracks not available in this user's catalog.
		// Keep their IDs in the snapshot until a later library sync adds them.
		const missing = automaticDownloads([...wanted], settings.ignored, state.saved);
		const ids = api.toIds(missing).map((id) => library[id].remote);
		const desired = new Set(ids);
		for (const [id, kind] of state.waiting)
			if (kind === "auto" && !desired.has(id)) state.waiting.delete(id);
		// Android reconciles the entire automatic queue in one command, even
		// while waiting for Wi-Fi. Manual downloads are managed separately.
		if (!api.offline || state.reconcileOffline) {
			enqueue(ids, "auto", state.userInitiated);
			state.userInitiated = state.reconcileOffline = false;
		}
	}, [ready, key, revision, fav, library, api.toIds, api.offline, api.blocked, clearing]);

	useEffect(() => {
		const state = queue.current;
		if (!ready || !state?.initialized || state.key !== key || api.offline || !api.playlists) return;
		let live = true;
		let running = false;
		const current = () => live && queue.current === state && !state.clearing;
		async function refresh() {
			if (!current() || running) return;
			running = true;
			try {
				await refreshSubscriptions(state, api.playlists, api.fetchPlaylist, (list, items) => {
					updateSnapshot(updatedPlaylist, list.key, list.title, items);
					api.onPlaylist?.(list, items);
				}, current);
			} finally {
				running = false;
			}
		}
		refresh();
		const interval = setInterval(refresh, 900000);
		window.addEventListener("online", refresh);
		return () => {
			live = false;
			clearInterval(interval);
			window.removeEventListener("online", refresh);
		};
	}, [ready, key, api.offline, api.playlists]);

	function follow(list, enabled) {
		const state = queue.current;
		if (!ready || !state || state.clearing) return false;
		if (!updateSnapshot(setAutomatic, list, enabled)) return false;
		state.userInitiated = enabled;
		state.reconcileOffline = true;
		return true;
	}

	function enable(value) {
		const likes = queue.current?.settings.likes || [];
		return follow({ kind: "fav", key: favoritesKey, items: likes }, value);
	}

	async function clearDownloads() {
		const state = queue.current;
		if (!state || !ready || state.clearing) return;
		const before = state.settings;
		state.settings = clearedSettings(before);
		if (!persist(state)) {
			state.settings = before;
			return;
		}
		state.clearing = true;
		setClearing(true);
		state.waiting.clear();
		try {
			if (api.background) {
				await background(state, "clear");
			} else {
				await api.clear();
				state.saved = new Set();
			}
			if (queue.current === state && !state.saved.size)
				notify(ui.downloadsCleared);
		} catch {
			if (queue.current !== state) return;
			notify(ui.downloadFailed);
			if (api.background) await background(state, "status").catch(() => {});
			else state.saved = new Set(await api.list().catch(() => state.saved));
		} finally {
			state.clearing = false;
			if (queue.current === state) {
				state.active.clear();
				setTransfer(null);
				setJobs(new Set());
				setSaved(new Set(state.saved));
				setClearing(false);
			}
		}
	}
	function toggle(t) {
		const state = queue.current;
		const remove = saved.has(t.remote);
		if (
			!state ||
			state.clearing ||
			!ready ||
			jobs.has(t.remote) ||
			(api.offline && !remove)
		)
			return;
		if (!remove && api.blocked) return notify(blockedHint);
		const individual = new Set(state.settings.individual);
		if (remove) individual.delete(t.remote);
		else individual.add(t.remote);
		state.settings.individual = [...individual];
		const ignored = new Set(state.settings.ignored);
		if (remove && automaticTracks(state.settings).has(t.remote)) ignored.add(t.remote);
		else ignored.delete(t.remote);
		state.settings.ignored = [...ignored];
		persist(state);
		enqueue([t.remote], remove ? "remove" : "manual");
	}
	function track(t) {
		const done = saved.has(t.remote);
		const working = jobs.has(t.remote);
		return {
			done,
			working,
			progress: transfer?.id === t.remote ? transfer.fraction : 0,
			disabled: !ready || clearing || working || (api.offline && !done),
			label: working ? ui.downloading : done ? ui.savedOffline : ui.download,
			start: () => toggle(t),
			remove: () => toggle(t),
		};
	}
	function playlist(list) {
		const state = queue.current;
		const previous = state?.settings.lists?.find((l) => l.key === list.key);
		const {
			items,
			unique,
			count,
			working: busy,
			progress,
			done: savedBatch,
		} = batchStatus(list, library, saved, jobs, previous, transfer);
		const syncable = list.kind === "fav" || (!list.kind && !!list.key);
		const following = list.kind === "fav" ? auto : !!previous?.auto;
		const done = following ? count === unique.length : savedBatch;
		const working = busy && (!!previous || following) &&
			unique.some((id) => jobs.has(id) && !saved.has(id));
		const disabled = !ready || clearing || (syncable
			? api.offline && !following && !previous
			: busy || !items.length || (api.offline && !done));
		const manage = syncable && (following || !!previous);
		const snapshot = {
			...list,
			items: list.kind === "fav"
				? state?.settings.likes ?? items
				: api.offline && previous ? previous.items : items,
		};
		return {
			key: list.key,
			working,
			progress,
			done,
			disabled,
			syncable,
			following,
			manage,
			title: list.kind === "fav" ? ui.fav : list.title,
			count,
			total: unique.length,
			canFetch: !api.offline,
			waiting: working && api.blocked
				? api.mobileDownloads ? ui.waitNetwork : ui.waitWifi
				: null,
			follow: (value) => follow(snapshot, value),
			remove() {
				if (!state || disabled || (!done && !manage)) return;
				const targets = following && list.kind === "fav"
					? snapshot.items
					: previous?.items ?? unique;
				const ok = updateSnapshot((settings) => ({
					...settings,
					...(list.kind === "fav" && { auto: false }),
					lists: (settings.lists || []).filter((l) => l.key !== list.key),
				}));
				if (!ok) return;
				state.reconcileOffline = true;
				const remove = removableTracks(state.settings, [...new Set(targets)], list.kind);
				if (remove.length) enqueue(remove, "remove");
				else notify(ui.offlineRemoved);
			},
			label: working
				? count + " / " + unique.length
				: done
					? ui.savedOffline
					: ui.download,
			start() {
				if (!state || disabled || done) return;
				if (syncable) {
					if (follow(snapshot, true)) notify(ui.autoDownloadStarted);
					return;
				}
				if (api.blocked && count < unique.length) return notify(blockedHint);
				state.settings.lists = [
					...(state.settings.lists || []).filter((l) => l.key !== list.key),
					{ key: list.key, kind: list.kind, items: unique },
				];
				persist(state);
				enqueue(unique, "manual");
			},
		};
	}
	return {
		auto,
		enable,
		ready: ready && !clearing,
		clearing,
		clearDownloads,
		bytes: api.bytes,
		waiting:
			api.blocked && jobs.size
				? api.mobileDownloads
					? ui.waitNetwork
					: ui.waitWifi
				: null,
		saved,
		jobs,
		toggle,
		track,
		updatePlaylist: (key, title, items) => updateSnapshot(updatedPlaylist, key, title, items),
		renamePlaylist: (key, title) => updateSnapshot(renamedPlaylist, key, title),
		forgetPlaylist: (key) => updateSnapshot(withoutPlaylist, key),
		collection(kind, ids, id = "") {
			return playlist({ key: "sawnic-" + kind + ":" + id, kind, ids });
		},
		playlist,
	};
}
