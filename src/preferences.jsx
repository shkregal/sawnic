import { SelectField } from "./SelectField";
import { Storage } from "./Storage";
import { SleepPanel } from "./sleep";
import { bands, presets } from "./sound";
import { SettingsGroup } from "./SettingsGroup";
import { UpdateSettings } from "./updates";
import { useEffect, useRef, useState } from "react";
import {
	AudioLines,
	ChevronDown,
	PanelsTopLeft,
	SlidersHorizontal,
	Power,
	HardDriveDownload,
	UserRound,
	ListMusic,
	PanelBottom,
	AudioWaveform,
	RotateCcw,
	Palette,
	PanelLeft,
	Plug,
} from "lucide-react";
import { LanguageSelect, useLocale } from "./locale";
import { minSpeed, maxSpeed, shiftSpeed, pitchShift } from "./playback.js";
import { Appearance } from "./features";

function Toggle({ label, description, checked, disabled, onChange, inputRef }) {
	return (
		<label className="prefToggle">
			<span>
				{label}
				{description && <small>{description}</small>}
			</span>
			<input
				ref={inputRef}
				type="checkbox"
				role="switch"
				aria-label={label}
				disabled={disabled}
				checked={checked}
				onChange={(e) => onChange(e.target.checked)}
			/>
		</label>
	);
}
export function PlaybackSettings({
	speed,
	setSpeed,
	preservePitch,
	setPreservePitch,
}) {
	const { ui, number, quantity } = useLocale();
	const shift = pitchShift(speed, preservePitch);
	const rateText = number(Number(speed.toFixed(3))) + "×";
	const pitchText = (shift > 0 ? "+" : "") + quantity("semitones", shift);
	return (
		<>
			<div className="speedPanel">
				<div className="speedHeading">
					<label htmlFor="playback-speed">{ui.playbackSpeed}</label>
					<output htmlFor="playback-speed">{rateText}</output>
				</div>
				<input
					id="playback-speed"
					type="range"
					min={minSpeed}
					max={maxSpeed}
					step="0.01"
					onDoubleClick={() => setSpeed(1)}
					value={speed}
					aria-valuetext={rateText}
					style={{
						"--value": ((speed - minSpeed) / (maxSpeed - minSpeed)) * 100 + "%",
					}}
					onChange={(e) => setSpeed(e.target.valueAsNumber)}
				/>
				<div className="speedTicks">
					{[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((value) => (
						<button
							key={value}
							type="button"
							aria-pressed={speed === value}
							onClick={() => setSpeed(value)}
						>
							{number(value)}
						</button>
					))}
				</div>
				{!preservePitch && (
					<div className="pitchControls">
						<button
							type="button"
							aria-label={ui.lowerPitch}
							title={ui.lowerPitch}
							disabled={speed <= minSpeed}
							onClick={() => setSpeed(shiftSpeed(speed, -1))}
						>
							−{quantity("semitones", 1)}
						</button>
						<div>
							<small>{ui.pitch}</small>
							<output>{pitchText}</output>
						</div>
						<button
							type="button"
							aria-label={ui.raisePitch}
							title={ui.raisePitch}
							disabled={speed >= maxSpeed}
							onClick={() => setSpeed(shiftSpeed(speed, 1))}
						>
							+{quantity("semitones", 1)}
						</button>
					</div>
				)}
			</div>
			<Toggle
				label={ui.preservePitch}
				description={ui.preserveHint}
				checked={preservePitch}
				onChange={setPreservePitch}
			/>
			<button
				type="button"
				className="resetNav"
				disabled={speed === 1}
				onClick={() => setSpeed(1)}
			>
				<RotateCcw size={15} />
				{ui.resetSpeed}
			</button>
		</>
	);
}
const tabs = [
	["general", PanelsTopLeft],
	["sound", AudioLines],
	["appearance", Palette],
	["sidebar", PanelLeft],
	["integrations", Plug],
];
export function Preferences({
	remote,
	focusTray,
	setFocusTray,
	account,
	remember,
	saving,
	syncError,
	format,
	dense,
	setDense,
	reportStats,
	setReportStats,
	files,
	sound,
	sleep,
	countdown,
	startPage,
	startPages,
	setStartPage,
	doubleClickTracks,
	setDoubleClickTracks,
	sections,
	hidden,
	setHidden,
}) {
	const { ui, quantity, language } = useLocale();
	const [tab, setTab] = useState("general");
	const [prefs, setPrefs] = useState(null),
		[busy, setBusy] = useState(false),
		[error, setError] = useState(false);
	const tabsRef = useRef(null);
	const traySwitch = useRef(null);
	useEffect(() => {
		if (!focusTray) return;
		if (tab !== "general") {
			setTab("general");
			return;
		}
		if (!traySwitch.current) return;
		traySwitch.current.scrollIntoView({ block: "center" });
		traySwitch.current.focus({ preventScroll: true, focusVisible: true });
		setFocusTray(false);
	}, [focusTray, setFocusTray, tab, prefs]);
	useEffect(() => {
		let mounted = true;
		window.sawnic
			.desktopInfo()
			.then((state) => {
				if (mounted) setPrefs(state);
			})
			.catch(() => setError(true));
		const stop = window.sawnic.discordStatus((status) =>
			setPrefs((last) => last && { ...last, status }),
		);
		return () => {
			mounted = false;
			stop();
		};
	}, []);
	async function update(patch) {
		setBusy(true);
		setError(false);
		try {
			setPrefs(await window.sawnic.desktopUpdate(patch));
		} catch {
			setError(true);
		} finally {
			setBusy(false);
		}
	}
	function navigate(e) {
		const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
		if (!step) return;
		e.preventDefault();
		e.stopPropagation();
		const i =
			(tabs.findIndex(([t]) => t === tab) + step + tabs.length) % tabs.length;
		setTab(tabs[i][0]);
		tabsRef.current.children[i].focus();
	}
	return (
		<>
			<div
				className="prefTabs"
				role="tablist"
				aria-label={ui.settings}
				onKeyDown={navigate}
				ref={tabsRef}
			>
				{tabs.map(([id, Icon]) => (
					<button
						type="button"
						key={id}
						id={"tab-" + id}
						role="tab"
						aria-selected={tab === id}
						tabIndex={tab === id ? 0 : -1}
						aria-controls="pref-body"
						onClick={() => setTab(id)}
					>
						<Icon size={18} />
						{ui[id]}
					</button>
				))}
			</div>
			<div
				role="tabpanel"
				key={tab}
				className="prefBody"
				id="pref-body"
				aria-labelledby={"tab-" + tab}
			>
				{error && <p role="alert">{ui.prefFailed}</p>}
				{tab === "sound" && (
					<SoundSettings {...sound} sleep={sleep} countdown={countdown} />
				)}
				{tab === "general" && (
					<>
						<UpdateSettings Toggle={Toggle} />
						<SettingsGroup title={ui.controlSettings} icon={SlidersHorizontal}>
							<LanguageSelect showIcon={false} />
							<label className="preferenceSelect startSection">
								{ui.startSection}
								<SelectField
									id="startPage"
									value={startPage}
									onChange={(e) => setStartPage(e.target.value)}
								>
									{startPages.map((key) => (
										<option key={key} value={key}>
											{ui[key]}
										</option>
									))}
								</SelectField>
							</label>
							<Toggle
								label={ui.doubleClickTracks}
								checked={doubleClickTracks}
								onChange={setDoubleClickTracks}
								description={ui.doubleClickTracksHint}
							/>
						</SettingsGroup>
						{prefs && (
							<SettingsGroup title={ui.windowSettings} icon={Power}>
								<Toggle
									label={ui.autostart}
									checked={prefs.autostart}
									disabled={busy}
									onChange={(autostart) => update({ autostart })}
								/>
								{prefs.autostart && (
									<div className="preferenceChild">
										<Toggle
											label={ui.startMinimized}
											checked={prefs.startMinimized}
											disabled={busy}
											onChange={(startMinimized) => update({ startMinimized })}
										/>
									</div>
								)}
								<Toggle
									inputRef={traySwitch}
									label={ui.closeToTray}
									description={prefs.trayAvailable ? ui.trayHint : ui.noTray}
									checked={prefs.closeToTray && prefs.trayAvailable}
									disabled={busy || !prefs.trayAvailable}
									onChange={(closeToTray) => update({ closeToTray })}
								/>
							</SettingsGroup>
						)}
						<SettingsGroup title={ui.downloadSettings} icon={HardDriveDownload}>
							<Toggle
								label={ui.autoDownload}
								checked={files.auto}
								disabled={!files.ready}
								onChange={files.enable}
								description={ui.autoDownloadHint}
							/>
							<Storage {...{ files, ui, quantity, language }} />
						</SettingsGroup>
						<SettingsGroup title={ui.accountSettings} icon={UserRound}>
							<Toggle
								label={ui.reportStats}
								description={ui.statsHint}
								checked={reportStats}
								onChange={setReportStats}
							/>
							{account.canSave ? (
								<Toggle
									label={ui.remember}
									checked={account.remembered}
									disabled={saving}
									onChange={remember}
								/>
							) : (
								<p>{ui.sessionOnly}</p>
							)}
							<dl className="sourceInfo">
								<div>
									<dt>{ui.server}</dt>
									<dd>Navidrome</dd>
								</div>
								{format && (
									<div>
										<dt>{ui.trackFormat}</dt>
										<dd>{format.toUpperCase()}</dd>
									</div>
								)}
							</dl>
							{syncError && <p role="status">{ui.syncError}</p>}
						</SettingsGroup>
					</>
				)}
				{tab === "appearance" && (
					<>
						<Appearance />
						<Toggle label={ui.compact} checked={dense} onChange={setDense} />
					</>
				)}
				{tab === "sidebar" && (
					<>
						<small className="prefHint">{ui.sidebarHint}</small>
						{sections.map(([key]) => (
							<Toggle
								key={key}
								label={ui[key]}
								checked={!hidden.includes(key)}
								onChange={(on) => {
									if (!on && startPage === key) setStartPage("home");
									setHidden((prev) =>
										on ? prev.filter((k) => k !== key) : [...prev, key],
									);
								}}
							/>
						))}
						<button
							className="resetNav"
							disabled={!hidden.length}
							onClick={() => setHidden([])}
						>
							{ui.showAll}
						</button>
					</>
				)}
				{tab === "integrations" && prefs && (
					<>
						<Toggle
							label={ui.remoteEnable}
							checked={remote.enabled}
							description={remote.enabled
								? ui[remote.status] + " · " + remote.code
								: ui.remoteHint}
							onChange={remote.setEnabled}
						/>
						<Toggle
							label="Discord Rich Presence"
							checked={prefs.discord}
							description={ui.discordHint}
							disabled={busy}
							onChange={(discord) => update({ discord })}
						/>
						<div className="discordConfig">
							<small role="status" className={"discordState " + prefs.status}>
								{ui["discord_" + prefs.status]}
							</small>
							<small>{ui.discordHelp}</small>
						</div>
					</>
				)}
			</div>
		</>
	);
}

function SoundSettings({
	sleep,
	countdown,
	previousMode,
	setPreviousMode,
	showSpeed,
	setShowSpeed,
	showQuality,
	setShowQuality,
	autoplay,
	setAutoplay,
	normalize,
	setNormalize,
	level,
	setLevel,
	eq,
	setEq,
	values,
	setValues,
	fade,
	setSeconds,
}) {
	const { ui, number } = useLocale();
	const timerRef = useRef(null);
	const time = fade ? number(fade) + " " + ui.secondsShort : ui.fadeOff;
	function change(i, v) {
		setValues(values.map((old, j) => (j === i ? v : old)));
		setEq(true);
	}
	return (
		<div className="soundPanel">
			<SettingsGroup title={ui.playbackSettings} icon={ListMusic}>
				<details className="sleepSetting" ref={timerRef}>
					<summary>
						{ui.sleepTimer}
						<span>{sleep.active ? countdown : ui.fadeOff}</span>
						<ChevronDown size={16} />
					</summary>
					<SleepPanel
						sleep={sleep}
						countdown={countdown}
						close={() => {
							timerRef.current.open = false;
						}}
					/>
				</details>
				<Toggle
					label={ui.autoplay}
					description={ui.autoplayHint}
					checked={autoplay}
					onChange={setAutoplay}
				/>
				<div className="previousMode">
					<div id="previousLabel">{ui.previousButton}</div>
					<div className="eqPresets" role="group" aria-labelledby="previousLabel">
						{[
							["auto", ui.previousAuto],
							["previous", ui.previousTrack],
							["restart", ui.previousRestart],
						].map(([mode, label]) => (
							<button
								type="button"
								key={mode}
								aria-pressed={previousMode === mode}
								onClick={() => setPreviousMode(mode)}
							>
								{label}
							</button>
						))}
					</div>
					<small aria-live="polite">
						{previousMode === "auto"
							? ui.previousAutoHint
							: previousMode === "previous"
								? ui.previousTrackHint
								: ui.previousRestartHint}
					</small>
				</div>
				<div className="fadeControl">
					<div className="speedHeading">
						<label htmlFor="crossfade">{ui.crossfade}</label>
						<output htmlFor="crossfade">{time}</output>
					</div>
					<input
						id="crossfade"
						type="range"
						min="0"
						max="12"
						step="1"
						value={fade}
						aria-valuetext={time}
						style={{ "--value": (fade / 12) * 100 + "%" }}
						onChange={(e) => setSeconds(e.target.valueAsNumber)}
					/>
					<small>{ui.fadeHint}</small>
				</div>
			</SettingsGroup>
			<SettingsGroup title={ui.playerSettings} icon={PanelBottom}>
				<Toggle
					label={ui.showSpeed}
					description={ui.speedHint}
					checked={showSpeed}
					onChange={setShowSpeed}
				/>
				<Toggle
					label={ui.showQuality}
					description={ui.qualityHint}
					checked={showQuality}
					onChange={setShowQuality}
				/>
			</SettingsGroup>
			<SettingsGroup title={ui.audioSettings} icon={AudioWaveform}>
				<Toggle
					label={ui.normalize}
					description={ui.normalizeHint}
					checked={normalize}
					onChange={setNormalize}
				/>
				{normalize && (
					<div className="eqPresets" role="group" aria-label={ui.gainLevel}>
						{["quiet", "normal", "loud"].map((l) => (
							<button
								type="button"
								key={l}
								aria-pressed={l === level}
								onClick={() => setLevel(l)}
							>
								{ui[l]}
							</button>
						))}
					</div>
				)}
				<Toggle label={ui.equalizer} checked={eq} onChange={setEq} />
				<div className="eqPresets" role="group" aria-label={ui.eqPresets}>
					{Object.entries(presets).map(([id, v]) => (
						<button
							type="button"
							key={id}
							aria-pressed={v.every((n, i) => values[i] === n)}
							onClick={() => {
								setValues(v);
								setEq(true);
							}}
						>
							{ui[id]}
						</button>
					))}
				</div>
				<div className="bands" data-enabled={eq}>
					{bands.map((hz, i) => {
						const v = values[i],
							text = (v > 0 ? "+" : "") + number(v);
						const label = hz >= 1000 ? number(hz / 1000) + "k" : number(hz);
						return (
							<label key={hz}>
								<output>{text}</output>
								<input
									type="range"
									min="-12"
									max="12"
									step="1"
									value={v}
									aria-label={hz + " " + ui.hz}
									aria-valuetext={text + " " + ui.db}
									style={{
										"--low": Math.min(50, ((v + 12) * 100) / 24) + "%",
										"--high": Math.max(50, ((v + 12) * 100) / 24) + "%",
									}}
									onChange={(e) => change(i, e.target.valueAsNumber)}
									onDoubleClick={() => change(i, 0)}
								/>
								<span>{label}</span>
							</label>
						);
					})}
				</div>
				<small className="eqCaption">{ui.eqHint}</small>
			</SettingsGroup>
		</div>
	);
}
