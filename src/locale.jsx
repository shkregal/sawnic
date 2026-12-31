import { createContext, useContext, useMemo, useState, useEffect } from "react";
import { Languages, ChevronDown } from "lucide-react";
import { createLocale, languages, supportedLanguage } from "./i18n.js";

const Context = createContext(null);
const key = "sawn.language";
export const useLocale = () => useContext(Context);
export function LocaleProvider({ children }) {
	const [language, setLanguage] = useState(() => {
		try {
			return supportedLanguage(localStorage.getItem(key));
		} catch {
			return "en";
		}
	});
	const locale = useMemo(
		() => ({ ...createLocale(language), setLanguage }),
		[language],
	);
	useEffect(() => {
		document.documentElement.lang = language;
		window.sawnic.desktopLanguage(language);
		try {
			localStorage.setItem(key, language);
		} catch {}
	}, [language]);
	return <Context.Provider value={locale}>{children}</Context.Provider>;
}
export function LanguageSelect() {
	const { language, ui, setLanguage } = useLocale();
	return (
		<label className="language">
			<Languages size={18} />
			{ui.language}
			<span className="languagePicker">
				<select
					aria-label={ui.language}
					value={language}
					onChange={(event) => setLanguage(event.target.value)}
				>
					{Object.entries(languages).map(([code, name]) => (
						<option key={code} value={code} lang={code}>
							{name}
						</option>
					))}
				</select>
				<ChevronDown size={16} aria-hidden="true" />
			</span>
		</label>
	);
}
