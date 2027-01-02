import { useId, useRef, useState } from "react";
import { Check, Infinity as AnyMood, LoaderCircle } from "lucide-react";
import { choices } from "./mixTuning";

const symbols = {
	sad: <>
		<path d="M9.8 23A6.2 6.2 0 0 1 9 10.7a9.35 9.35 0 0 1 17.7.9A5.9 5.9 0 0 1 31 23Z" />
		<path d="M13.5 27 11 31.7M21 27l-4 7.5M28.5 27 26 31.7" fill="none" stroke="currentColor" strokeWidth="3.3" />
	</>,
	aggressive: <path d="M24 2.8c1-.9 2.6-.1 2.25 1.45L23 16h9a1.5 1.5 0 0 1 1 2.55L15.76 37.2c-1.09 1.14-2.67.11-2.3-1.39L17 23.8H8.3a1.5 1.5 0 0 1-1.1-2.6Z"/>,
	happy: <>
		<circle cx="20" cy="20" r="9.1"/>
		{Array.from({ length: 8 }, (_, i) =>
			<path key={i} transform={"rotate(" + 45*i + " 20 20)"} d="M20 3.3v3.8" stroke="currentColor" strokeWidth="3.1"/>)}
	</>,
	relaxed: <path d="M4 12q4-4.4 8 0t8 0t8 0t8 0M4 20q4-4.4 8 0t8 0t8 0t8 0M4 28q4-4.4 8 0t8 0t8 0t8 0"
		fill="none" stroke="currentColor" strokeWidth="3.4"/>,
	danceable: <path d="M5 17v6M12.5 10v20M20 5v30M27.5 10v20M35 17v6"
		fill="none" stroke="currentColor" strokeWidth="4.6"/>,
	energy: <path d="M17 2.8C19 14 7 15.5 7 25.3A13 13 0 0 0 18.4 38c-8.3-6.5 1.3-11.4 1.2-16.5 4.8 4 9 10.4 2.2 16.4A13.2 13.2 0 0 0 33 24.7c0-6-2-9.2-4.6-12.5-.3 3.8-1.7 5.55-3.1 6.1C26.4 10.1 22.3 5.5 17 2.8Z"/>,
};

export function MoodPicker({ ui, value, onApply, pending }) {
	const title = useId();
	const latest = useRef(0);
	const [failed, setFailed] = useState(false);
	const active = pending ?? value.mood;
	async function choose(option) {
		const mood = option === active ? "any" : option;
		if (mood === active) return;
		const request = ++latest.current;
		setFailed(false);
		try {
			const ok = await onApply({ ...value, mood });
			if (request === latest.current) setFailed(!ok);
		} catch {
			if (request === latest.current) setFailed(true);
		}
	}
	return (
		<div className="moodPicker" role="group" aria-labelledby={title} aria-busy={pending != null}>
			<div className="moodHeading">
				<h2 id={title}>{ui.tune_mood}</h2>
				{pending != null && <LoaderCircle className="moodLoading" size={18} aria-label={ui.tuneBusy} />}
				<button className="anyMood" aria-pressed={active === "any"} onClick={() => choose("any")}>
					<AnyMood size={20} aria-hidden="true" />{ui.tune_moodAny}
				</button>
			</div>
			<div className="moodGrid">
				{choices.mood.filter(mood => mood !== "any").map(mood => (
					<button key={mood} className="moodTile" data-mood={mood}
						aria-pressed={active === mood} onClick={() => choose(mood)}>
						<span className="moodRecord" aria-hidden="true">
							<span className="moodLabel">
								<svg viewBox="0 0 40 40" fill="currentColor" strokeLinecap="round">{symbols[mood]}</svg>
							</span>
						</span>
						<span className="moodCheck" aria-hidden="true"><Check size={16}/></span>
						<strong>{ui["tune_" + mood]}</strong>
					</button>
				))}
			</div>
			{failed && <p role="alert">{ui.noMix}</p>}
		</div>
	);
}
