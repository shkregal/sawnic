import { useId } from "react";
import { RefreshCw } from "lucide-react";
import { VersionHistory } from "./ReleaseNotes";

export function SettingsGroup({
	title,
	icon: Icon,
	caption,
	action,
	children,
	className = "",
}) {
	const id = useId();
	return (
		<section className={("settingsGroup " + className).trim()} aria-labelledby={id}>
			<div className="settingsHeading">
				<Icon size={19} aria-hidden="true" />
				<div>
					<h3 id={id}>{title}</h3>
					{caption && <small>{caption}</small>}
				</div>
				{action}
			</div>
			{children}
		</section>
	);
}

export function UpdateGroup({
	locale,
	result,
	version,
	checking,
	busy,
	check,
	compact,
	children,
}) {
	const { ui } = locale;
	return (
		<SettingsGroup
			className={checking ? "updateSettings checking" : "updateSettings"}
			title={ui.updates}
			icon={RefreshCw}
			caption={version && "Sawnic " + version}
			action={
				<button
					type="button"
					className="checkRelease"
					aria-busy={checking}
					disabled={checking || busy}
					onClick={() => check(true)}
				>
					{compact ? ui.checkNow : ui.checkUpdates}
				</button>
			}
		>
			{children}
			<VersionHistory version={version} result={result} locale={locale} />
		</SettingsGroup>
	);
}
