// The server's bitRate is in kbps. A transcoding limit is not a measurement.
const formats = {
	"audio/mpeg": "MP3",
	"audio/mp3": "MP3",
	"audio/flac": "FLAC",
	"audio/x-flac": "FLAC",
	"audio/aac": "AAC",
	"audio/mp4a-latm": "AAC",
	"audio/mp4": "M4A",
	"audio/x-m4a": "M4A",
	"audio/wav": "WAV",
	"audio/x-wav": "WAV",
	"audio/ogg": "OGG",
	"audio/vorbis": "VORBIS",
	"audio/opus": "OPUS",
};

function validRate(value) {
	return Number.isFinite(value) && value >= 1 && value <= 100000
		? Math.round(value)
		: null;
}

export function qualityLabel(track, source, unit) {
	const original = /^[a-z0-9]{1,10}$/i.test(track.format || "")
		? track.format.toUpperCase()
		: "";
	const mime = source?.mime?.split(";")[0].trim().toLowerCase();
	const limit = validRate(source?.limit);
	const format = formats[mime] || (limit || source?.downloadedMp3 ? "MP3" : original);
	const converted = limit || source?.downloadedMp3 || format !== original;
	const rate = validRate(source?.bitRate) || (!converted && validRate(track.bitRate));
	const estimated = track.seconds > 0 && validRate(source?.bytes * 8 / (1000 * track.seconds));
	const value = rate || (estimated && "≈" + estimated) || (limit && "≤" + limit);
	return [format, value && value + " " + unit].filter(Boolean).join(" · ");
}
