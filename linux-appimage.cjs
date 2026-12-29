const { writeFileSync } = require("node:fs");
const path = require("node:path");
const {
	generateAppRunScript,
} = require("app-builder-lib/out/targets/appimage/appImageUtil.js");

// The extract-and-run runtime shares one directory per image. When a second
// launch gives focus to the first, the exiting runtime unlinks that directory.
// Keep a private set of hard links for Electron and its on-demand subprocesses.
module.exports = async ({ electronPlatformName, appOutDir, packager }) => {
	if (electronPlatformName !== "linux") return;
	const launcher = generateAppRunScript({
		ExecutableName: packager.executableName,
	});
	const guard = `#!/usr/bin/env bash
set -e
if [[ -n "$APPIMAGE" && "\${APPDIR##*/}" == appimage_extracted_* ]]; then
    instance=$(mktemp -d -- "\${APPDIR%/*}/sawnic.XXXXXXXX")
    trap 'rm -rf -- "$instance"' EXIT
    cp -al -- "$APPDIR" "$instance/app" || cp -a -- "$APPDIR/." "$instance/app/"
    export APPDIR="$instance/app"
    "$APPDIR/AppRun" "$@"
    exit $?
fi
`;
	// electron-builder stages the packaged files over its default AppRun.
	writeFileSync(path.join(appOutDir, "AppRun"), guard + launcher, {
		mode: 0o755,
	});
};
