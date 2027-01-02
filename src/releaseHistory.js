import { newer } from "../desktop/updates.mjs";

// Newest first. Keep a local copy so removing a GitHub release never
// removes its history. scripts/release-notes.mjs uses the same translations.
export const releases = [
	{
		version: "0.7.3",
		en: [
			"Search by artist, track and album in any order. Extra spaces no longer affect matches.",
			"See the top result or filter by tracks, artists, albums and playlists. Search opens with recent queries, genres and albums.",
			"Desktop navigation and the Genres page have tighter spacing.",
			"Discord Rich Presence is on by default for new desktop profiles. Saved choices stay unchanged. Manage sharing in Settings → Integrations.",
		],
		ru: [
			"Ищи музыку по исполнителю, названию трека и альбому в любом порядке. Лишние пробелы больше не мешают поиску.",
			"В поиске появились лучшее совпадение и фильтры по трекам, исполнителям, альбомам и плейлистам. До ввода запроса видны история поиска, жанры и альбомы.",
			"На ПК уменьшили отступы в боковой панели и в разделе «Жанры».",
			"В новых профилях на ПК Discord Rich Presence включён по умолчанию. Сохранённый выбор не изменится. Управлять показом музыки можно в настройках интеграций.",
		],
	},
	{
		version: "0.7.2",
		en: [
			"Album covers appear one at a time in mix banners on Home.",
			"On Android, the sign-in form fits above the keyboard on smaller screens.",
			"Android Autofill can now match the sign-in form to Sawnic’s app ID.",
			"Android track lists keep artist names on one line. Tap a name to open the artist’s page.",
		],
		ru: [
			"Обложки альбомов в баннерах на главной появляются по очереди.",
			"На Android форма входа стала компактнее, чтобы клавиатура не перекрывала кнопку «Войти».",
			"Автозаполнение Android теперь может распознать Sawnic по идентификатору приложения.",
			"В списках треков на Android имена исполнителей занимают одну строку. Нажми на имя, чтобы открыть страницу исполнителя.",
		],
	},
	{
		version: "0.7.1",
		en: [
			"Open My Wave directly from the desktop sidebar or Android Library.",
			"Choose a mood, tempo and balance of familiar and new songs for My Wave and Your Mix.",
			"Tuning a mix keeps the current song and tracks you queued next.",
			"Track radio and autoplay use similar songs from your server when available.",
		],
		ru: [
			"«Моя волна» теперь в боковом меню на ПК и в медиатеке на Android.",
			"В «Моей волне» и «Твоём миксе» можно выбрать настроение, темп и баланс знакомых и новых песен.",
			"При смене настроек микса сохраняются текущий трек и песни, которые ты поставил следующими.",
			"Радио и автовоспроизведение учитывают похожие треки с сервера, когда они доступны.",
		],
	},
	{
		version: "0.7.0",
		en: [
			"Each mix on Home has a smaller, distinct banner.",
			"Top This Week features your server’s most played tracks.",
			"Control desktop playback from the Android notification or lock screen.",
			"Read version history offline in Settings.",
		],
		ru: [
			"Баннеры на главной стали компактнее.",
			"В «Топе недели» собраны хиты твоего сервера.",
			"Управляй музыкой на ПК из шторки и с экрана блокировки Android.",
			"История изменений в настройках доступна офлайн.",
		],
	},
	{
		version: "0.6.9",
		en: [
			"Top Charts opens on 7 days by default. Switching periods keeps tracks visible while new covers load.",
			"Chart counts line up and artist links are easier to read.",
		],
		ru: [
			"Чарт по умолчанию открывается за 7 дней. При смене периода треки остаются на экране, пока загружаются обложки.",
			"Выровняли счётчики прослушиваний и поправили ссылки на исполнителей.",
		],
	},
	{
		version: "0.6.8",
		en: [
			"Switch between 7 days, 30 days and all time in Top Charts.",
			"Find Top Charts below Genres in the desktop sidebar and Android Library.",
		],
		ru: [
			"В чарте можно выбрать 7 дней, 30 дней или всё время.",
			"Топ-чарт появился под жанрами в боковой панели на ПК и в медиатеке Android.",
		],
	},
	{
		version: "0.6.7",
		en: [
			"Control desktop playback from your phone with Sawnic Connect.",
			"Keep playlists offline, undo playlist deletion and resume your queue on Android.",
			"Listening history counts a play after you hear 75% of a track.",
		],
		ru: [
			"Sawnic Connect позволяет управлять музыкой на ПК с телефона.",
			"Добавили автозагрузку плейлистов, отмену удаления и восстановление очереди на Android.",
			"Прослушивание засчитывается после 75% трека.",
		],
	},
	{
		version: "0.6.6",
		en: [
			"Choose single or double click to play a song and what happens when you close the desktop window.",
			"Rename or delete a playlist from its menu. Track update progress in Settings.",
		],
		ru: [
			"На ПК можно выбрать одинарный или двойной клик для запуска песни и действие при закрытии окна.",
			"Переименование и удаление плейлистов переехали в меню. В настройках виден ход обновления.",
		],
	},
	{
		version: "0.6.5",
		en: [
			"Create playlists on both platforms and drag tracks onto desktop playlists.",
			"Keep your playback speed when changing songs.",
		],
		ru: [
			"Создавай плейлисты на ПК и Android. На ПК треки можно перетаскивать в плейлист.",
			"Скорость воспроизведения сохраняется при смене песни.",
		],
	},
	{
		version: "0.6.4",
		en: ["Show the audio format and bitrate in the player. See server charts with Sawnic Charts."],
		ru: ["В плеере можно включить показ формата и битрейта. Появились общие чарты сервера."],
	},
	{
		version: "0.6.3",
		en: ["Explore artist profiles and open each artist’s page on a collaboration."],
		ru: ["Появились страницы исполнителей. У совместных треков можно открыть каждого артиста отдельно."],
	},
	{
		version: "0.6.2",
		en: ["Home shows favorite tracks in a compact list on desktop and Android."],
		ru: ["На главной любимые треки собраны в компактный список."],
	},
	{
		version: "0.6.1",
		en: ["Android can resume after an interruption. Shuffle and repeat are in the full player."],
		ru: ["На Android музыка возобновляется после прерывания. В плеер добавили перемешивание и повтор."],
	},
	{
		version: "0.6.0",
		en: ["Discover music with My Wave and manage downloaded tracks in Settings."],
		ru: ["Появились «Моя волна» и управление скачанной музыкой в настройках."],
	},
	{
		version: "0.5.8",
		en: ["Downloads continue in the background on Android. Desktop settings tabs stay aligned."],
		ru: ["На Android загрузки продолжаются в фоне. На ПК выровняли вкладки настроек."],
	},
	{
		version: "0.5.7",
		en: ["Save collections offline, filter playlists on Android and navigate with side mouse buttons on desktop."],
		ru: ["Добавили загрузку подборок, фильтры на Android и навигацию боковыми кнопками мыши на ПК."],
	},
	{
		version: "0.5.6",
		en: ["Android system bars follow the app theme, including OLED black."],
		ru: ["Системные панели Android учитывают тему приложения, включая чёрную тему для OLED."],
	},
	{
		version: "0.5.5",
		en: ["Drag the edge of the desktop sidebar to resize or collapse it."],
		ru: ["Потяни за край боковой панели на ПК, чтобы изменить её ширину или свернуть."],
	},
	{
		version: "0.5.4",
		en: ["The Android update screen follows the app theme."],
		ru: ["Окно обновления на Android учитывает тему приложения."],
	},
	{
		version: "0.5.3",
		en: ["Install updates in the app and switch mixes faster."],
		ru: ["Обновления можно устанавливать из приложения. Подборки переключаются быстрее."],
	},
	{
		version: "0.5.2",
		en: ["Sawnic packages include the GPLv3 license and notices."],
		ru: ["В установщики добавили лицензию GPLv3 и уведомления об авторских правах."],
	},
	{
		version: "0.5.1",
		en: ["Previous restarts the track after three seconds. Press twice to go back one song."],
		ru: ["Через три секунды после начала песни кнопка «Назад» возвращает к её началу. Двойное нажатие включает предыдущий трек."],
	},
	{
		version: "0.5.0",
		en: ["Reopen a cached library while it syncs. Adjust sound and playback on Android."],
		ru: ["Библиотека открывается из кэша и обновляется в фоне. На Android появились настройки звука."],
	},
];

export function releaseChanges(result, language) {
	if (!result?.tag) return [];
	const version = result.tag.replace(/^v/, "");
	const local = releases.find((entry) => entry.version === version);
	return result.notes?.[language] ?? local?.[language] ?? result.notes?.en ?? local?.en ?? [];
}

export function releaseHistory(installed, result, language) {
	if (!installed) return [];
	const entries = releases
		.filter(({ version }) => !newer(version, installed))
		.map((entry) => ({ version: entry.version, changes: entry[language] ?? entry.en }));
	const changes = releaseChanges(result, language);
	if (changes.length && newer(result.tag, installed))
		entries.unshift({ version: result.tag.replace(/^v/, ""), changes });
	return entries;
}
