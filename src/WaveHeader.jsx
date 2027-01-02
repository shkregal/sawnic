import { useId } from "react";
import { AudioLines } from "lucide-react";

function WaveBackdrop() {
	const id = useId();
	return (
		<svg className="waveBackdrop" viewBox="0 0 760 160" preserveAspectRatio="none" aria-hidden="true">
			<defs>
				<linearGradient id={id + "-swell"} x2="0" y2="1">
					<stop stopColor="#52bfff" />
					<stop offset=".38" stopColor="#1977fc" />
					<stop offset="1" stopColor="#123a9c" stopOpacity=".15" />
				</linearGradient>
				<linearGradient id={id + "-surf"} x2="0" y2="1">
					<stop stopColor="#74e4ff" />
					<stop offset=".32" stopColor="#1f9cff" />
					<stop offset="1" stopColor="#1253cf" />
				</linearGradient>
				<linearGradient id={id + "-depth"} x2="0" y2="1">
					<stop stopColor="#184ebf" />
					<stop offset="1" stopColor="#081d4e" />
				</linearGradient>
			</defs>
			<path d="M-5 75 C177 231 280 -15 438 35 S623 125 772 22 V170 H-5Z"
				fill={`url(#${id}-swell)`} opacity=".72" />
			<path d="M-5 110 C157 17 261 193 442 88 S605 12 772 85 V170 H-5Z"
				fill={`url(#${id}-surf)`} opacity=".48" />
			<path d="M-5 153 C220 190 265 17 441 69 S640 151 772 42 V170 H-5Z"
				fill={`url(#${id}-depth)`} />
			<path d="M-5 155 C222 202 345 167 494 75 S648 13 772 57 V170 H-5Z"
				fill={`url(#${id}-surf)`} />
			<path d="M-5 142 C175 127 284 213 497 100 S697 55 772 78 V170 H-5Z"
				fill={`url(#${id}-swell)`} />
			<path d="M-5 150 C232 114 397 206 578 114 S735 70 772 79 V170 H-5Z"
				fill={`url(#${id}-depth)`} opacity=".79" />
		</svg>
	);
}

export function WaveHeader({ title, children }) {
	return (
		<div className="waveHeader">
			<WaveBackdrop />
			<div className="waveTitle">
				<AudioLines aria-hidden="true" size={34} />
				<h1>{title}</h1>
			</div>
			{children}
		</div>
	);
}
