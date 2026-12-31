import { useEffect, useRef, useState } from "react";
import { usePreference } from "./usePreference";
import { createMixer, trackGain, presets, validBands } from "./sound";

export function useSound(audio, volume, tags) {
	const [mode, setPreviousMode] = usePreference("previousMode", "auto");
	const previousMode = mode === "restart" || mode === "previous" ? mode : "auto";
	const [showSpeed, setShowSpeed] = usePreference("showSpeed", false);
	const [showQuality, setShowQuality] = usePreference("showQuality", false);
	const [autoplay, setAutoplay] = usePreference("autoplay", true);
	const [normalize, setNormalize] = usePreference("normalize", false);
	const [level, setLevel] = usePreference("gainLevel", "normal");
	const gain = normalize ? trackGain(tags, level) : 1;
	const [eq, setEq] = usePreference("equalizer", false);
	const [stored, setValues] = usePreference("bands", presets.flat);
	const [seconds, setSeconds] = usePreference("crossfade", 0);
	const values = validBands(stored);
	const fade =
		Number.isInteger(seconds) && seconds >= 0 && seconds <= 12 ? seconds : 0;
	const [deck, setDeck] = useState(0);
	const mixer = useRef(null);
	useEffect(() => () => mixer.current?.close(), []);
	useEffect(() => {
		mixer.current?.normalize(audio.current, gain);
	}, [gain, deck]);
	useEffect(() => {
		mixer.current?.equalize(eq ? values : presets.flat);
	}, [eq, values]);
	useEffect(() => {
		audio.current.volume = volume / 100;
		mixer.current?.volume(volume / 100);
	}, [volume, deck]);
	useEffect(() => {
		if (!fade) mixer.current?.cancel();
	}, [fade]);
	return {
		sleep: (value) => mixer.current?.sleep(value),
		settings: {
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
		},
		deck,
		start() {
			if (!mixer.current) {
				mixer.current = createMixer(new AudioContext());
				mixer.current.equalize(eq ? values : presets.flat);
			}
			mixer.current.start(audio.current, gain);
		},
		swap(length) {
			mixer.current?.swap(audio.current, length);
			if (length) setDeck((d) => 1 - d);
		},
		playing: () => mixer.current?.playing(audio.current),
		cancel: () => mixer.current?.cancel(),
	};
}
