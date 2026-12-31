import { SelectField } from "./SelectField";
import { createContext, useContext, useMemo, useState, useEffect } from "react";
import { Languages } from "lucide-react";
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
export function LanguageSelect({ showIcon = true }) {
	const { language, ui, setLanguage } = useLocale();
	return (
		<label className="language preferenceSelect">
			{showIcon && <Languages size={18} aria-hidden="true" />}
			{ui.language}
			<SelectField
				aria-label={ui.language}
				value={language}
				onChange={(event) => setLanguage(event.target.value)}
			>
				{Object.entries(languages).map(([code, name]) => (
					<option key={code} value={code} lang={code}>
						{name}
					</option>
				))}
			</SelectField>
		</label>
	);
}
