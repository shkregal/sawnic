import { accents, themes } from "../src/appearance.js";
import { useState } from "react";
import { UpdateSettings } from "./Updates";
import { bands, presets } from "../src/sound.js";
import { pitchShift, shiftSpeed } from "../src/playback.js";

function Switch({ label, hint, value, change }) {
	return (
		<label className="row setting autoSave">
			<div>
				{label}
				{hint && <small>{hint}</small>}
			</div>
			<input
				type="checkbox"
				role="switch"
				aria-label={label}
				checked={value}
				onChange={(e) => change(e.target.checked)}
			/>
		</label>
	);
}
function Choices({ choices, label, active, change, ui }) {
	return (
		<div className="choices" role="group" aria-label={label}>
			{choices.map((key) => (
				<button
					key={key}
					aria-pressed={key === active}
					onClick={() => change(key)}
				>
					{ui[key]}
				</button>
			))}
		</div>
	);
}
function Slider({ label, value, min, max, step = 1, change, text }) {
	return (
		<label className="soundSlider">
			<span>{label}</span>
			<input
				type="range"
				min={min}
				max={max}
				step={step}
				value={value}
				style={{ "--pos": ((value - min) * 100) / (max - min) + "%" }}
				aria-label={label}
				aria-valuetext={text}
				onChange={(e) => change(e.target.valueAsNumber)}
			/>
			<output>{text}</output>
		</label>
	);
}
export function SpeedPanel({ now, ui, quantity, change }) {
	const [speed, setSpeed] = useState(now.speed || 1);
	const [preserve, setPreserve] = useState(!!now.preserve);
	function rate(value, keep = preserve) {
		setSpeed(value);
		setPreserve(keep);
		change({ id: now.id, speed: value, preserve: keep });
	}
	const pitch = pitchShift(speed, preserve);
	return (
		<div className="speedSheet">
			<Slider
				label={ui.playbackSpeed}
				min={0.5}
				max={2}
				step={0.01}
				value={speed}
				text={Number(speed.toFixed(2)) + "×"}
				change={(v) => rate(v)}
			/>
			<div className="choices">
				{[0.5, 0.75, 1, 1.25, 1.5, 2].map((n) => (
					<button key={n} aria-pressed={n === speed} onClick={() => rate(n)}>
						{n}×
					</button>
				))}
			</div>
			{!preserve && (
				<div className="row pitchStep">
					<button
						aria-label={ui.lowerPitch}
						disabled={speed <= 0.5}
						onClick={() => rate(shiftSpeed(speed, -1))}
					>
						−1
					</button>
					<span>
						{ui.pitch} · {quantity("semitones", pitch)}
					</span>
					<button
						aria-label={ui.raisePitch}
						disabled={speed >= 2}
						onClick={() => rate(shiftSpeed(speed, 1))}
					>
						+1
					</button>
				</div>
			)}
			<Switch
				label={ui.preservePitch}
				value={preserve}
				change={(v) => rate(speed, v)}
			/>
		</div>
	);
}

export function Settings({
	updates,
	ui,
	account,
	change,
	children,
	langSelect,
	files,
	storage,
	quality,
	words,
	eqFailed,
}) {
	const [tab, setTab] = useState("general");
	const options = account.options;
	function toggle(key, hint) {
		return (
			<Switch
				label={ui[key]}
				hint={hint}
				value={options[key]}
				change={(value) => change({ [key]: value })}
			/>
		);
	}
	const preset = Object.keys(presets).find((k) =>
		presets[k].every((v, i) => options.bands[i] === v),
	);
	return (
		<div className="mobileSettings">
			<Choices
				choices={["general", "sound", "appearance"]}
				label={ui.settings}
				active={tab}
				change={setTab}
				ui={ui}
			/>
			{tab === "general" && (
				<>
					<h2>{account.user}</h2>
					<p>{account.server}</p>
					<div className="row setting">
						{ui.language}
						{langSelect}
					</div>
					<label className="row setting">
						{ui.startSection}
						<select
							value={options.start}
							onChange={(e) => change({ start: e.target.value })}
						>
							{[
								"home",
								"library",
								"search",
								"fav",
								"albums",
								"artists",
								"songs",
								"recent",
							].map((k) => (
								<option key={k} value={k}>
									{ui[k]}
								</option>
							))}
						</select>
					</label>
					<Switch
						label={ui.autoDownload}
						hint={
							files.jobs.size
								? (files.waiting || ui.downloading) + " · " + files.jobs.size
								: ui.autoDownloadHint
						}
						value={files.auto}
						change={files.enable}
					/>
					{toggle("mobileDownloads", ui.mobileDownloadsHint)}
					{storage}
					{toggle("reportStats", ui.statsHint)}
					<UpdateSettings state={updates} Switch={Switch} />
					{children}
				</>
			)}
			{tab === "sound" && (
				<>
					{toggle("showSpeed", ui.speedHint)}
					{options.showSpeed && toggle("sameSpeed", ui.sameSpeedHint)}
					{toggle("showQuality", ui.qualityHint)}
					{toggle("autoplay", ui.autoplayHint)}
					{toggle("normalize", ui.normalizeHint)}
					{options.normalize && (
						<Choices
							choices={["quiet", "normal", "loud"]}
							label={ui.gainLevel}
							active={options.level}
							change={(level) => change({ level })}
							ui={ui}
						/>
					)}
					<div className="fadeSetting">
						<Slider
							label={ui.crossfade}
							min={0}
							max={12}
							value={options.fade}
							text={
								options.fade ? options.fade + " " + ui.secondsShort : ui.fadeOff
							}
							change={(fade) => change({ fade })}
						/>
						<small>{ui.fadeHint}</small>
					</div>
					{toggle("equalizer")}
					{eqFailed && options.equalizer && <p role="status">{words.noEq}</p>}
					<Choices
						choices={Object.keys(presets)}
						label={ui.eqPresets}
						active={options.equalizer ? preset : null}
						change={(k) => change({ equalizer: true, bands: presets[k] })}
						ui={ui}
					/>
					{bands.map((hz, i) => (
						<Slider
							key={hz}
							label={(hz >= 1000 ? hz / 1000 + "k" : hz) + " " + ui.hz}
							value={options.bands[i]}
							min={-12}
							max={12}
							text={
								(options.bands[i] > 0 ? "+" : "") +
								options.bands[i] +
								" " +
								ui.db
							}
							change={(value) =>
								change({
									equalizer: true,
									bands: options.bands.map((v, j) => (j === i ? value : v)),
								})
							}
						/>
					))}
					<h2>{words.quality}</h2>
					{["wifi", "cell"].map((k) => (
						<label key={k} className="row setting">
							{words[k]}
							<select
								value={account[k]}
								onChange={(e) => quality(k, +e.target.value)}
							>
								{[0, 96, 128, 192, 256, 320].map((v) => (
									<option key={v} value={v}>
										{v ? v + " kbps" : words.original}
									</option>
								))}
							</select>
						</label>
					))}
					<p>{words.hint}</p>
				</>
			)}
			{tab === "appearance" && (
				<>
					<h2>{ui.theme}</h2>
					<Choices
						choices={themes}
						label={ui.theme}
						active={options.theme}
						change={(theme) => change({ theme })}
						ui={ui}
					/>
					<h2>{ui.accent}</h2>
					<div className="choices swatches">
						{Object.entries(accents).map(([k, colors]) => (
							<button
								key={k}
								style={{ background: colors[0] }}
								aria-label={ui[k]}
								aria-pressed={options.accent === k}
								onClick={() => change({ accent: k })}
							/>
						))}
					</div>
					{toggle("compact")}
				</>
			)}
		</div>
	);
}
