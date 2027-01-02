import { build } from "esbuild";
import {
	readFileSync as read,
	mkdirSync,
	writeFileSync,
	copyFileSync,
} from "node:fs";
mkdirSync("dist", { recursive: true });
await build({
	entryPoints: ["src/app.jsx"],
	outfile: "dist/app.js",
	bundle: true,
	minify: true,
	target: "chrome144",
	jsx: "automatic",
	define: { "process.env.NODE_ENV": '"production"' },
});
for (const name of [
	"disc.svg",
	"rubik-cyrillic-variable.woff2",
	"zalando-sans-latin-variable.woff2",
])
	copyFileSync("assets/" + name, "dist/" + name);
writeFileSync(
	"dist/app.css",
	["src/app.css", "src/search.css", "src/select.css", "src/storage.css", "src/settings.css", "src/favoriteTracks.css", "src/artist.css", "src/playlist.css", "src/mixBanner.css"]
		.map((file) => read(file, "utf8"))
		.join("\n")
		.replace("RUBIK", "rubik-cyrillic-variable.woff2")
		.replace("ZALANDO", "zalando-sans-latin-variable.woff2"),
);
writeFileSync(
	"dist/index.html",
	`<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: sawnic:; media-src sawnic:; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" href="disc.svg"><title>Sawnic</title><link rel="stylesheet" href="app.css"></head>
<body>
<div hidden>${read("assets/disc.svg", "utf8")}</div>
<div id="root"></div><script src="app.js"></script></body></html>`,
);
