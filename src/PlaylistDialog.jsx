import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Check, ListMusic, Plus, Search, X } from "lucide-react";
import { TrackWindow } from "./TrackWindow";
import { trackBatch } from "./trackRange.js";
import { trackTime } from "./playback.js";
import { duplicateName, playlistLimit, playlistMatches, toggleTrack } from "./playlists.js";

export function PlaylistName({
	list, lists, ui, notify, renaming, setRenaming, save, disabled,
}) {
	const input = useRef(null);
	const [pending, setPending] = useState("");

	useLayoutEffect(() => {
		if (renaming) {
			input.current.focus();
			input.current.select();
		}
	}, [renaming]);

	async function finish(event) {
		const title = event.currentTarget.value.trim();
		setRenaming(false);
		if (!title || title === list.title.trim()) return;
		if (duplicateName(lists, title, list.key)) return notify(ui.duplicateList);
		setPending(title);
		try {
			await save(title);
		} catch (err) {
			const reason = String(err);
			if (reason.endsWith("changed")) notify(ui.listChanged);
			else if (reason.endsWith("duplicateList")) notify(ui.duplicateList);
			else notify(ui.listSaveFailed);
		} finally {
			setPending("");
		}
	}

	return (
		<h1 className="playlistName">
			{renaming ? (
				<input
					ref={input}
					defaultValue={list.title}
					aria-label={ui.playlistName}
					placeholder={ui.playlistName}
					maxLength={100}
					autoComplete="off"
					enterKeyHint="done"
					onBlur={finish}
					onKeyDown={(event) => {
						if (event.nativeEvent.isComposing) return;
						if (event.key !== "Escape" && event.key !== "Enter") return;
						event.preventDefault();
						event.stopPropagation();
						// Commit through blur only, so Enter cannot send two updates.
						if (event.key === "Escape") event.currentTarget.value = "";
						event.currentTarget.blur();
					}}
				/>
			) : (
				<button
					type="button"
					onClick={() => setRenaming(true)}
					title={ui.renameList}
					disabled={disabled || !!pending}
					aria-busy={!!pending}
				>
					{pending || list.title}
				</button>
			)}
		</h1>
	);
}

export function DeletePlaylistDialog({ list, ui, format, submit, close }) {
	const dialog = useRef(null);

	useLayoutEffect(() => {
		const el = dialog.current;
		el.showModal();
		return () => el.close();
	}, []);

	function confirm(event) {
		event.preventDefault();
		submit();
	}

	return (
		<dialog
			ref={dialog}
			className="playlistActionDialog"
			aria-labelledby="playlistActionTitle"
			aria-describedby="deletePlaylistHint"
			onClick={(event) => {
				if (event.target === event.currentTarget) close();
			}}
			onCancel={(event) => {
				event.preventDefault();
				close();
			}}
		>
			<form onSubmit={confirm}>
				<h2 id="playlistActionTitle">{format("confirmDelete", { name: list.title })}</h2>
				<p id="deletePlaylistHint">{ui.deleteListHint}</p>
				<div className="playlistDialogActions">
					<button type="button" onClick={close}>
						{ui.cancel}
					</button>
					<button type="submit" className="confirmDelete">
						{ui.deleteButton}
					</button>
				</div>
			</form>
		</dialog>
	);
}

export function PlaylistDialog({
	draft, db, lists, ui, quantity, format, cover, save, close, mobile = false,
}) {
	const dialog = useRef(null);
	const input = useRef(null);
	const results = useRef(null);
	const [choosing, setChoosing] = useState(!!draft.choose);
	const [name, setName] = useState(draft.name || "");
	const [ids, setIds] = useState(() => [...new Set(draft.ids)]);
	const [query, setQuery] = useState("");
	const [review, setReview] = useState(false);
	const [limit, setLimit] = useState(trackBatch);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState(false);
	const selected = useMemo(() => new Set(ids), [ids]);
	const candidates = review ? ids : db.ids;
	const searching = !!query.trim();
	const choices = useMemo(
		() => searching ? playlistMatches(db, candidates, query, limit + 1) : candidates,
		[db, candidates, searching, query, limit],
	);
	const seconds = ids.reduce((n, id) => n + db.library[id].seconds, 0);
	const duplicate = !!name.trim() && duplicateName(lists, name);
	const stale = db.toIds(ids.map((id) => db.library[id].remote)).length !== ids.length;
	const first = db.library[ids[0]];
	const canCreate = !saving && !stale && !duplicate && !!name.trim();

	function status() {
		if (stale) return ui.listChanged;
		if (duplicate) return ui.duplicateList;
		if (error) return ui.listSaveFailed;
		if (ids.length >= playlistLimit)
			return format("playlistLimit", { count: playlistLimit });
		return ui.serverPlaylist;
	}

	useLayoutEffect(() => {
		const el = dialog.current;
		el.showModal();
		return () => el.close();
	}, []);
	useLayoutEffect(() => {
		if (!mobile && !choosing) input.current.focus();
	}, [choosing, mobile]);

	function search(text) {
		setQuery(text);
		setLimit(trackBatch);
		results.current.scrollTop = 0;
	}
	async function submit(target) {
		if (target ? saving || stale : !canCreate) return;
		setSaving(true);
		setError(false);
		try {
			await save({ target, ids, name: name.trim() });
			close();
		} catch {
			setError(true);
			setSaving(false);
		}
	}

	return (
		<dialog ref={dialog} className={"playlistDialog" + (choosing ? " choosing" : "")}
			aria-labelledby="playlistHeading"
			onCancel={(e) => {
				e.preventDefault();
				if (!saving) close();
			}}
		>
			<div className="playlistHeading">
				<h2 id="playlistHeading">{choosing ? ui.add : ui.create}</h2>
				<button disabled={saving} onClick={close} aria-label={ui.close}><X size={21} /></button>
			</div>
			{choosing ? (
				<div className="playlistRows">
					<button className="playlistOption newList" disabled={saving} onClick={() => {
						setChoosing(false);
						setError(false);
					}}>
						<span className="playlistIcon"><Plus size={23} /></span>{ui.create}
					</button>
					{lists.filter((l) => l.key && !l.hidden && !l.readonly).map((l) => {
						const added = l.ids?.includes(first.id) || l.items?.includes(first.remote);
						const art = l.cover || db.library[l.ids?.[0]]?.cover;
						return (
							<button key={l.key} className="playlistOption" onClick={() => submit(l)}
								disabled={saving || added || stale}>
								{art ? cover({ cover: art }) : <span className="playlistIcon"><ListMusic size={19} /></span>}
								<span className="playlistMeta">
									<strong>{l.title}</strong>
									<small>{added ? ui.alreadyAdded : quantity("trackCount", l.count ?? l.ids?.length ?? 0)}</small>
								</span>
								{added && <Check size={18} />}
							</button>
						);
					})}
				</div>
			) : (
				<>
					<div className="playlistInfo">
						<div className="playlistSleeve" aria-hidden="true">
							{first?.cover ? cover(first) : <ListMusic size={32} />}
						</div>
						<div className="playlistFields">
							<input
								ref={input}
								value={name}
								onChange={(e) => {
									setName(e.target.value);
									setError(false);
								}}
								maxLength={100} aria-label={ui.playlistName} placeholder={ui.playlistName}
								disabled={saving} aria-invalid={duplicate}
								onKeyDown={(e) => {
									if (e.key === "Enter" && !e.nativeEvent.isComposing) submit();
								}} />
							<small aria-live="polite">
								{quantity("trackCount", ids.length)}{seconds > 0 && " · " + trackTime(seconds)}
							</small>
						</div>
					</div>
					<div className="playlistTabs">
						{[false, true].map((tab) => (
							<button key={String(tab)} aria-pressed={review === tab} onClick={() => {
								setReview(tab);
								search("");
							}}>
								{tab ? ui.selectedTracks + " (" + ids.length + ")" : ui.library}
							</button>
						))}
					</div>
					<div className="playlistSearch">
						<Search size={17} />
						<input placeholder={ui.searchCollection} aria-label={ui.searchCollection}
							value={query} onChange={(e) => search(e.target.value)} />
						{query && <button aria-label={ui.clearSearch} onClick={() => search("")}><X size={17} /></button>}
					</div>
					<div className="playlistRows" ref={results}>
						<TrackWindow
							count={searching ? Math.min(choices.length, limit) : choices.length}
							setLimit={searching && choices.length > limit ? setLimit : null}
						>
							{(start, end) => choices.slice(start, end).map((id) => {
								const t = db.library[id];
								const checked = selected.has(id);
								const Mark = checked ? Check : Plus;
								return (
									<button className="playlistOption" key={id}
										aria-pressed={checked}
										disabled={saving || (!checked && ids.length >= playlistLimit)}
										onClick={() => setIds((old) => toggleTrack(old, id))}>
										{cover(t)}
										<span className="playlistMeta">
											<strong>{t.name || ui.untitled}</strong>
											<small>{t.artist}</small>
										</span>
										<small>{t.seconds > 0 && trackTime(t.seconds)}</small>
										<span className="playlistMark"><Mark size={15} strokeWidth={2.6} /></span>
									</button>
								);
							})}
						</TrackWindow>
						{!choices.length && <div className="playlistEmpty">
							{review && !ids.length ? ui.chooseFromLibrary : ui.noResults}
						</div>}
					</div>
				</>
			)}
			{(!choosing || error || stale) && (
				<div className="playlistFooter">
					<small role="status">{status()}</small>
					{!choosing && (
						<button disabled={!canCreate} onClick={() => submit()}>
							{saving ? ui.playlistSaving : ui.createButton}
						</button>
					)}
				</div>
			)}
		</dialog>
	);
}
