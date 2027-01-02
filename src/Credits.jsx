export function AlbumLink({ track, open, label, children }) {
	const title = children ?? <strong>{track.name}</strong>;
	if (track.removed || !track.album) return title;
	return (
		<button
			type="button"
			className="albumTitleLink"
			title={label + " · " + track.album}
			onClick={() => open(track)}
		>
			{title}
		</button>
	);
}

export function Credits({ track, open, album = false, inline = false }) {
	const people = (album && track.albumCredits) || track.credits;
	if (!open || track.removed || !people?.[0]?.artist) return track.artist;
	// Inline links let the entire artist list share one ellipsis on a phone.
	if (inline) return (
		<span className="creditLinks">
			{people.map((person, i) => (
				<span key={person.artistKey}>
					{i > 0 && ", "}
					<span
						className="creditName"
						role="link"
						tabIndex={0}
						onClick={(event) => {
							event.stopPropagation();
							open(person);
						}}
						onKeyDown={(event) => {
							if (event.key === "Enter") open(person);
						}}
					>{person.artist}</span>
				</span>
			))}
		</span>
	);
	return (
		<span className={people.length > 1 ? "creditLinks multiple" : "creditLinks"}>
			{people.map((person, i) => (
				<span className="creditUnit" key={person.artistKey}>
					<button
						type="button"
						className="creditName"
						onClick={() => open(person)}
					>
						{person.artist}
					</button>{i+1 < people.length && ", "}</span>
			))}
		</span>
	);
}

// Keep a single Play/Pause button for the keyboard. In double-click mode
// it covers just the icon, and links keep their own click actions.
export function SongTarget({
	className,
	label,
	select,
	doubleClick = false,
	children,
}) {
	function playRow(event) {
		if (!event.target.closest("button")) select();
	}
	return (
		<div
			className={className + " songTarget"}
			data-double-click={doubleClick || undefined}
			onDoubleClick={doubleClick ? playRow : undefined}
		>
			<button
				type="button"
				className="songHit"
				aria-label={label}
				onClick={select}
			/>
			{children}
		</div>
	);
}
