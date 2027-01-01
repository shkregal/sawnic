import { memo, useId, useRef } from "react";
import { ChevronRight, History, X } from "lucide-react";
import { releaseChanges, releaseHistory } from "./releaseHistory.js";

function Changes({ items }) {
	return (
		<ul className="changeList">
			{items.map((text, i) => <li key={i}>{text}</li>)}
		</ul>
	);
}

export function WhatsNew({ result, locale }) {
	const items = releaseChanges(result, locale.language);
	if (!items.length) return null;
	return (
		<div className="whatsNew">
			<h3>{locale.ui.whatsNew}</h3>
			<Changes items={items} />
		</div>
	);
}

export const VersionHistory = memo(function VersionHistory({ version, result, locale }) {
	const { ui, language } = locale;
	const dialog = useRef(null);
	const title = useId();
	const entries = releaseHistory(version, result, language);
	if (!entries.length) return null;
	function open() {
		const node = dialog.current;
		node.showModal();
		node.querySelector(".releaseTimeline").scrollTop = 0;
	}
	return (
		<>
			<button className="versionHistory" type="button" onClick={open} aria-haspopup="dialog">
				<History size={17} aria-hidden="true" />
				{ui.releaseHistory}
				<ChevronRight size={17} aria-hidden="true" />
			</button>
			<dialog
				ref={dialog}
				className="historyDialog"
				aria-labelledby={title}
				onClick={(event) => {
					if (event.target === event.currentTarget) dialog.current.close();
				}}
			>
				<div className="historyHeading">
					<h2 id={title}>{ui.releaseHistory}</h2>
					<button type="button" onClick={() => dialog.current.close()} aria-label={ui.close}>
						<X size={19} />
					</button>
				</div>
				<ol className="releaseTimeline" tabIndex={0} aria-labelledby={title}>
					{entries.map((entry) => {
						const current = entry.version === version;
						const available = entry.version === result?.tag?.replace(/^v/, "") && !current;
						return (
							<li key={entry.version} aria-current={current ? "true" : undefined}>
								<h3>
									{entry.version}
									{(current || available) && (
										<span>{current ? ui.installedVersion : ui.availableVersion}</span>
									)}
								</h3>
								<Changes items={entry.changes} />
							</li>
						);
					})}
				</ol>
			</dialog>
		</>
	);
});
