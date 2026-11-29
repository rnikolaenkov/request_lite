# Proposal — экспорт коллекции в Hurl (.hurl)

## Why

Часть API-проектов живёт ручными запросами в Postman-подобных клиентах, и их превращение в CI-автотесты требует переписывания на plain-text формат. Экспорт проекта Request Lite в один исполняемый `.hurl`-файл (формат [Hurl](https://github.com/Orange-OpenSource/hurl)) закрывает issue #5 (пункт 4 из roadmap #1) тем же паттерном «чистый генератор без зависимостей», что curl-экспорт (`lib/curl.js`) и Postman/Bruno-импорт — новых npm-зависимостей не нужно.

## What Changes

- Новый чистый генератор `src/renderer/src/lib/hurl.js`: вход — `{name, requests[]}` (снимки записей хранилища), выход — текст `.hurl`. Переиспользует общие помощники экспорта `buildUrlForExport` и `exportHeaders` из `lib/curl.js` (query, авто Content-Type, auth → заголовки/query — правила переносятся без дублирования).
- Новый IPC-канал `export:saveHurl` в main: диалог сохранения (`showSaveDialog`, имя по умолчанию `<имя проекта>.hurl`) + запись файла (`writeFile`). Конкретный канал вместо обобщённого `data:saveFile` — по прецеденту отклонённого обобщённого `data:pickAndReadDirectory` в Bruno-изменении.
- Пункт меню «Экспорт коллекции в Hurl» рядом с импортами: push `menu:export-hurl` → preload → `App.vue exportHurl()` — снимки запросов активного проекта → генерация → сохранение через IPC. Отмена диалога — ничего не делать, ошибки — понятный alert.
- Содержимое файла: шапка-комментарий (имя проекта, пример `hurl --variable ...`, подсказка про `--test`/`--fail-on-error` — Hurl не считает HTTP-ошибки провалом по умолчанию), по одному entry на запрос в порядке сайдбара с комментарием `# <имя запроса>`; `{{var}}` — литерально, как в curl-экспорте.
- Границы маппинга: метод+URL первой строкой (query из params и apikey-query через `buildUrlForExport`); заголовки → `[Headers]`; json/text — тело инлайн; urlencoded → `[FormParams]`; form-data → `[MultipartFormData]` (значения-файлы литералом); basic → `[BasicAuth]`; `sslVerify: false` → `[Options]` `insecure: true`; GET/HEAD тело не несут (та же семантика `carriesBody`, что в curl-генераторе).

## Capabilities

### New Capabilities
- `hurl-export`: экспорт коллекции (активного проекта) в исполняемый `.hurl`-файл — save-диалог и запись файла в main, генерация entry из снимков запросов (метод/URL/query/заголовки/тела/auth/sslVerify), `{{var}}` литерально, шапка-комментарий с подсказкой запуска, порядок запросов как в сайдбаре.

### Modified Capabilities

- нет: curl-экспорт (`curl-exchange`), сниппеты (`code-snippets`) и импорты (`postman-import`, `bruno-import`) не меняются — переиспользование `buildUrlForExport`/`exportHeaders` не меняет их вывода.

## Impact

- **Код**: `src/renderer/src/lib/hurl.js` (новый), `src/main/ipc.js` (канал `export:saveHurl`), `src/preload/index.js` (`api.export.saveHurl`, `menu:export-hurl`), `src/main/index.js` (пункт меню), `src/renderer/src/App.vue` (`exportHurl`, общая с импортами обвязка ошибок), `AGENTS.md` (префикс IPC `export:*`, описание смоука, пункт e2e-чеклиста).
- **Спеки**: новая capability `hurl-export`; `curl-exchange`, `code-snippets`, `postman-import`, `bruno-import` не меняются.
- **Smoke**: фикстура-снимки запросов в тесте — проверки генератора (маппинг полей и тел, auth, sslVerify, `{{var}}` литерально, выключенные строки, порядок, шапка) и краевых тел (строки тел, начинающиеся с `#` и `[`).
- **Зависимости**: новых нет; сам hurl в зависимостях проекта не появляется — только внешняя ручная проверка (`hurl --variable ... file.hurl` на echo-сервере).
