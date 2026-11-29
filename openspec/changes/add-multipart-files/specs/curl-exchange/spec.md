# Spec Delta: curl-exchange

## MODIFIED Requirements

### Requirement: Семантика флагов curl при импорте
Парсер SHALL конвертировать флаги в поля запроса: `-X/--request` (включая слитные `-XPOST` и `--request=POST`) — метод; `-H/--header` — заголовки; `-d/--data/--data-raw/--data-binary` — тело (при `-d` без явного метода — POST); `--json` — тело json с `Content-Type: application/json`; `-F/--form` — тело form-data (значение с `@`-префиксом — `name=@path` — импортируется файловой строкой с путём `path`; значение без `@` — текстовой строкой); `-u/--user` — auth basic; `-b/--cookie` — заголовок Cookie; `-G/--get` — метод GET с данными `-d` в query-параметрах.

#### Scenario: -d без метода даёт POST
- **WHEN** пользователь импортирует `curl https://api.example.com -d 'a=1&b=2'`
- **THEN** вкладка имеет метод POST и тело `a=1&b=2`

#### Scenario: -u и -b конвертируются
- **WHEN** пользователь импортирует `curl -u user:pass -b 'k=v' https://api.example.com`
- **THEN** вкладка имеет auth basic (логин `user`, пароль `pass`) и заголовок `Cookie: k=v`

#### Scenario: -G переносит данные в query
- **WHEN** пользователь импортирует `curl -G https://api.example.com -d 'page=2' -d 'limit=10'`
- **THEN** вкладка имеет метод GET, URL `https://api.example.com` и params `page=2`, `limit=10`

#### Scenario: Слитная форма флага
- **WHEN** пользователь импортирует `curl -XPOST https://api.example.com`
- **THEN** вкладка имеет метод POST

#### Scenario: -F с файлом импортируется файловой строкой
- **WHEN** пользователь импортирует `curl -F 'photo=@/tmp/p.png' -F 'note=text' https://api.example.com`
- **THEN** вкладка имеет тело form-data: строка `photo` — файловая с путём `/tmp/p.png`, строка `note` — текстовая со значением `text`

### Requirement: Экспорт запроса в команду curl
Контекстное меню вкладки (правый клик по любой вкладке) SHALL содержать пункт «Сгенерировать код», строящий команду curl из снимка вкладки: не-GET метод → `-X`; заголовки → `-H`; bearer → заголовок `Authorization`, apikey → заголовок или query, basic → `-u`; тело json/text → `-d` с `Content-Type`, urlencoded → `--data-urlencode` на пару, form-data → `-F` на строку, где файловая строка выводится как `ключ=@путь`, текстовая — как `ключ=значение`; значения — в одинарных кавычках с экранированием `'` → `'\''`; переменные `{{var}}` — литерально.

#### Scenario: Экспорт запроса с auth и телом
- **WHEN** пользователь открывает меню вкладки с методом POST, URL `https://api.example.com`, bearer-токеном `t-1` и json-телом и выбирает «Сгенерировать код»
- **THEN** панель показывает команду curl с `-X POST`, `-H 'Authorization: Bearer t-1'` и `-d '{"…"}'` с `-H 'Content-Type: application/json'`

#### Scenario: Экспорт basic-авторизации
- **WHEN** пользователь экспортирует вкладку с auth basic (логин `user`, пароль `p@ss`)
- **THEN** команда содержит `-u 'user:p@ss'`

#### Scenario: Экранирование кавычек
- **WHEN** экспортируемое значение содержит одинарную кавычку
- **THEN** в команде кавычка экранирована как `'\''`, и команда корректно выполняется в shell

#### Scenario: Переменные литерально
- **WHEN** пользователь экспортирует вкладку с URL `{{baseUrl}}/echo`
- **THEN** команда содержит литеральный `{{baseUrl}}`, а не значение активного окружения

#### Scenario: Экспорт файловой строки form-data
- **WHEN** пользователь экспортирует вкладку с form-data: файловая строка `photo=/tmp/p.png` и текстовая `note=text`
- **THEN** команда содержит `-F 'photo=@/tmp/p.png' -F 'note=text'`

### Requirement: Круговая конвертация без потерь
Для любого снимка запроса последовательность «экспорт в curl → импорт команды» SHALL воспроизводить метод, URL (включая параметры), заголовки, тело (тип и содержимое) и auth.

#### Scenario: Round-trip
- **WHEN** запрос с params, заголовками, urlencoded-телом и basic-авторизацией экспортируется в curl, а команда импортируется обратно
- **THEN** новая вкладка содержит те же метод, URL с параметрами, заголовки, тело и авторизацию

#### Scenario: Round-trip файловой строки
- **WHEN** запрос с form-data (текстовая и файловая строки) экспортируется в curl, а команда импортируется обратно
- **THEN** новая вкладка содержит то же тело: файловая строка — файловой с тем же путём, текстовая — текстовой с тем же значением
