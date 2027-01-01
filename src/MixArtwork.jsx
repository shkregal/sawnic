import { memo } from "react";
import { Headphones } from "lucide-react";
import { Credits, SongTarget } from "./Credits";

// All five patterns use the same coordinate system. Curves either close
// or continue outside the viewBox so there are no cut ends behind controls.
function pattern(name, mobile) {
	const lines = (count, draw) =>
		Array.from({ length: count }, (_, i) => draw(i / (count - 1), i));
	const bell = (u) => Math.sin(Math.PI * u);
	switch (name) {
		case "discover":
			return lines(mobile ? 14 : 27, (u, i) => (
				<path key={i} opacity={0.26 + 0.55 * bell(u)} d={mobile
					? `M-80 ${141-35*u} C228 ${52+100*u} 303 ${222-107*u} 442 ${108-43*u}
					   S623 ${70+114*u} 749 ${98+46*u} S988 ${8+117*u} 1150 ${72+18*u}`
					: `M-80 ${177-60*u} C185 ${1+220*u} 274 ${330-165*u} 430 ${110-55*u}
					   S678 ${247-140*u} 801 ${96-32*u} S952 ${-29+269*u} 1100 ${140-140*u}`
				} />
			));
		case "yourMix":
			return lines(mobile ? 20 : 38, (u, i) => (
				<circle key={i} cx="670" cy="248" r={182 + 259*u + 131*u*u}
					opacity={0.15 + 0.65 * bell(u)} />
			));
		case "weeklyTop":
			return lines(mobile ? 44 : 85, (u, i) => {
				const n = i * (mobile ? 2 : 1);
				const peak = (x) => Math.exp(-(((n - x) / 6) ** 2));
				const height = 28 + 14*Math.sin(n*1.83) + (n%5)*6 +
					95*peak(38) + 85*peak(81) + 24*Math.sin(n*0.8);
				return <path key={i} strokeWidth={mobile ? 13 : 7}
					opacity={0.47 + 0.25*Math.sin(n*0.72)} d={`M${n*12} 200 V${185-height}`} />;
			});
		case "onRepeat":
			return lines(mobile ? 11 : 22, (u, i) => {
				const x = 260 + 145*u, y = 95 + 109*u;
				return <path key={i} opacity={0.43 + 0.4*bell(u)}
					d={`M650 93 c${x} -${y} ${x} ${y} 0 0 c-${x} -${y} -${x} ${y} 0 0Z`} />;
			});
		case "fresh":
			return <>
				{lines(mobile ? 19 : 37, (u, i) => (
					<path key={i} opacity={0.15 + 0.73*bell(u)}
						d={`M${210+u*400} 260 C${380+u*50} ${75-u*45} ${463+u*395} ${216-u*54} ${465+u*540} -50`} />
				))}
				{lines(mobile ? 6 : 11, (u, i) =>
					<path key={i} opacity=".38" d={`M${785+u*170} 220 Q${944+u*90} 137 1080 ${-27+u*190}`} />
				)}
			</>;
	}
}

export const MixArtwork = memo(function MixArtwork({ name, mobile = false }) {
	return (
		<svg className="mixPattern" viewBox="0 0 1000 185" preserveAspectRatio="none"
			fill="none" stroke="currentColor" strokeLinecap="round" aria-hidden="true">
			{pattern(name, mobile)}
		</svg>
	);
});

export function WeeklyLeaders({ mix, tracks, cover, play, openArtist, locale, limit = 3 }) {
	const { format, number, quantity } = locale;
	return (
		<div className="weeklyLeaders">
			{mix.ids.slice(0, limit).map((id, rank) => {
				const track = tracks[id];
				const count = mix.counts.get(id);
				return (
					<SongTarget key={id} className="weeklySong" select={() => play(rank)}
						label={format("playItem", { name: track.name + " · " + track.artist })}>
						<span className="weeklyRank">{rank + 1}</span>
						{cover(track)}
						<span className="weeklyTitle">
							<strong>{track.name}</strong>
							<span><Credits track={track} open={openArtist} /></span>
						</span>
						<span className="weeklyCount" title={quantity("playCount", count)}>
							<Headphones size={14} aria-hidden="true" />
							{number(count)}
						</span>
					</SongTarget>
				);
			})}
		</div>
	);
}
