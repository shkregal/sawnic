export function Credits({ track, open, album = false }) {
	const people = (album && track.albumCredits) || track.credits;
	if (!open || track.removed || !people?.[0]?.artist) return track.artist;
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

// The playback button fills the row. The credits are separate tab stops
// above it, so neither a pointer nor a keyboard activation bubbles to Play.
export function SongTarget({ className, label, select, children }) {
	return (
		<div className={className + " songTarget"}>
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
