# Tasks

## 1. Сборка multipart из Buffer в main (`http.js`)

- [x] 1.1 `src/main/http.js`: `buildMultipart` → `{boundary, body: Buffer}` — текстовые части через `Buffer.from`, файловые (`row.type === 'file'`) — чтение `fs/promises.readFile` в момент сборки, часть с `filename` и `Content-Type: application/octet-stream`; итог — `Buffer.concat`. Помощник `contentDispositionValue(name)` — экранирование `"` и `\` (D4), используется для текстовых и файловых частей. GET/HEAD — материализация тела (и чтение файлов) пропускается (D3). Проверка: смоук — `node scripts/smoke.mjs`.
- [x] 1.2 `src/main/http.js`: `buildRequest` → async; ошибки файлов — `codedError('FILE_NOT_FOUND'|'FILE_READ', …)` с путём до создания контроллера/таймера (D2); `sendRequest` — `await buildRequest`, передача `Buffer` в fetch. Проверка: смоук — обновлённые `await http.buildRequest(...)` (params/headers/INVALID_URL) плюс новые кейсы: смешанное тело побайтово (tmp-файл, D11), бинарь без искажений, экранирование имени файла с кавычкой/не-ASCII, `FILE_NOT_FOUND` на отсутствующем файле — `node scripts/smoke.mjs`.

## 2. Выбор файла: IPC и UI

- [x] 2.1 `src/main/ipc.js`: канал `http:pickFile` — `dialog.showOpenDialog({properties: ['openFile']})` → `{canceled, path}`; `src/preload/index.js`: `window.api.http.pickFile()`. Проверка: смоук не задевается (канал main-only); `npm run dev` — окно запускается.
- [x] 2.2 `src/renderer/src/components/KeyValueTable.vue`: опциональный проп `fileToggle` (default false) — 📎-переключатель типа строки (патчит `row.type`: `'file'` ↔ текст); у файловой строки значение читается как путь, клик по нему открывает `window.api.http.pickFile()`, отмена диалога не меняет строку; при выключенном пропе поле `type` не создаётся (Params/Headers/urlencoded/окружения не меняются). Проверка: `npm run dev` — таблицы без `fileToggle` выглядят как раньше.
- [x] 2.3 `src/renderer/src/components/RequestEditor.vue`: включить `fileToggle` для form-data-таблицы; новые строки form-data — текстовые (без `type`), поле `type: 'file'` переживает редактирование строк. Проверка: `npm run dev` — включить 📎 на строке, выбрать файл, путь в значении; перезапуск приложения — persist (связано с 3.1, досматривается в e2e).

## 3. Хранение

- [x] 3.1 `src/main/storage.js`: `saveRequest`/чтение не трогают строки без `type`; строки `form` нормализуются так, что `type: 'file'` сохраняется, содержимое файла в JSON не попадает (проверка на репо: запись — только путь). Проверка: смоук — сохранение запроса с файловой строкой читается обратно с `type: 'file'` и путём, в JSON нет содержимого файла — `node scripts/smoke.mjs`.

## 4. Curl-генератор и парсер

- [x] 4.1 `src/renderer/src/lib/curl.js` (генератор): файловая строка → `-F 'ключ=@<value>'` (экранирование кавычек прежнее), текстовая — как раньше. Проверка: смоук — экспорт form-data с текстовой и файловой строками — `node scripts/smoke.mjs`.
- [x] 4.2 `src/renderer/src/lib/curl.js` (парсер): значение `-F` с `@`-префиксом → строка `{type: 'file', value: <после @>}`; без `@` — текстовая; `-F 'k=@путь'` в импорте даёт файловую строку (D9). Проверка: смоук — round-trip «экспорт → импорт» файловой строки (путь и тип совпадают), текстовые `-F` не менялись — `node scripts/smoke.mjs`.

## 5. Echo-сервер и документация

- [x] 5.1 `scripts/echo-server.mjs`: `POST /echo/multipart` — парсер по boundary из Content-Type, JSON-сводка `{fields: [{name, value|filename, bytes, hex-фрагмент}]}` (D10). Проверка: запуск сервера, curl с `-F 'f=@file'` + текстовым полем → сводка корректна.
- [x] 5.2 `AGENTS.md`: «Архитектура» — `http:pickFile` в списке IPC-каналов; «Предметные правила» — multipart собирается из Buffer с файловыми частями (чтение в момент отправки, `FILE_NOT_FOUND`/`FILE_READ`), строки form-data `type: 'file'` (путь в `value`, содержимое не хранится), curl `-F 'k=@путь'` в обе стороны; «Верификация перед сдачей» — e2e-шаг с multipart-файлом (`/echo/multipart`). Проверка: текст согласован со спеками и design.md D1–D10.

## 6. Верификация перед сдачей

- [x] 6.1 `node scripts/smoke.mjs` — все проверки зелёные, новых npm-зависимостей нет.
- [x] 6.2 `npm run dev` — окно запускается.
- [ ] 6.3 Ручной e2e: echo-сервер → запрос POST form-data с текстовой `field1=value1` и файловой `photo` (📎 → файл с кавычкой/не-ASCII в имени) → отправка на `http://127.0.0.1:4545/echo/multipart` — сервер видит boundary, обе части, байты файла → удалить файл, отправить — ошибка `FILE_NOT_FOUND` с путём, приложение живо → save → переоткрыть (persist пути, содержимого в JSON нет) → перезапуск приложения — persist → «Сгенерировать код»: `-F 'photo=@…'` → импорт этой команды обратно — файловая строка → заблокированный запрос с файловой строкой не сохраняется агентом через MCP (guard) → экспорт в Hurl — `photo: @путь` в `[MultipartFormData]`.

## Workflow follow-up

- После завершения: `openspec-apply-change` уже выполнен → синк спек/archive по workflow проекта (issues: #7).
