// Генератор Hurl (https://hurl.dev) — исполняемый plain-text формат для CI.
// Чистая функция: вход — снимки записей хранилища, выход — текст .hurl.
// Запись файла — через IPC `export:saveHurl` (renderer без Node).
// Общие помощники экспорта (buildUrlForExport, exportHeaders) — из lib/curl.js:
// правила query и заголовков переносятся без дублирования, вывод cURL не меняется.
import { buildUrlForExport, exportHeaders } from './curl.js'

// GET/HEAD тело не несут — та же семантика carriesBody, что в curl-генераторе.
function carriesBody(snapshot) {
  const method = String(snapshot.method ?? 'GET').toUpperCase()
  return method !== 'GET' && method !== 'HEAD' && ((snapshot.body ?? {}).type ?? 'none') !== 'none'
}

// Инлайн-тело json/text — сырой строкой без ре-сериализации (конвенция сниппетов/curl).
function inlineBody(snapshot) {
  const body = snapshot.body ?? {}
  if (body.type === 'json') return String(body.json ?? '')
  if (body.type === 'text') return String(body.text ?? '')
  return ''
}

// Строки form-секций: включённые строки с непустым именем; значения как есть,
// значения-файлы `@путь` литералом (конвенция Postman/Bruno-импорта).
function formSectionRows(snapshot, field) {
  const rows = (snapshot.body ?? {})[field] ?? []
  return rows
    .filter((row) => row.enabled !== false && String(row.key ?? '') !== '')
    .map((row) => `${row.key}: ${row.value ?? ''}`)
}

// One entry: `# имя`, строка `МЕТОД URL`, тело, секции. Пустые секции не выводятся;
// дубли заголовков — повторяющимися строками (Hurl повторяет, как curl-экспорт).
export function generateHurlEntry(snapshot) {
  const method = String(snapshot.method ?? 'GET').toUpperCase()
  const url = buildUrlForExport(snapshot)
  const lines = []
  const name = String(snapshot.name ?? '')
  if (name) lines.push(`# ${name}`)
  lines.push(`${method} ${url}`)

  const carries = carriesBody(snapshot)
  const inline = carries ? inlineBody(snapshot) : ''
  if (inline) lines.push(...inline.split('\n'))

  const headers = exportHeaders(snapshot, { carriesBody: carries })
  if (headers.length) {
    lines.push('[Headers]')
    for (const header of headers) lines.push(`${header.key}: ${header.value ?? ''}`)
  }

  if (carries) {
    const formParams = formSectionRows(snapshot, 'urlencoded')
    if (formParams.length) {
      lines.push('[FormParams]')
      for (const row of formParams) lines.push(row)
    }
    const multipart = formSectionRows(snapshot, 'form')
    if (multipart.length) {
      lines.push('[MultipartFormData]')
      for (const row of multipart) lines.push(row)
    }
  }

  const auth = snapshot.auth ?? { type: 'none' }
  if (auth.type === 'basic') {
    lines.push('[BasicAuth]', `${auth.username ?? ''}: ${auth.password ?? ''}`)
  }

  if (snapshot.sslVerify === false) {
    lines.push('[Options]', 'insecure: true')
  }

  return lines.join('\n')
}

// Файл .hurl: шапка-комментарий + entry по одному на запрос в порядке сайдбара.
// Пустой проект — файл только с шапкой (валидно для Hurl).
export function generateHurlFile({ name, requests }) {
  const header = [
    `# ${String(name ?? 'Коллекция')} — экспорт Request Lite`,
    '# hurl --variable baseUrl=... <файл>.hurl',
    '# Hurl не считает HTTP-ошибки провалом по умолчанию — для CI используйте --test или --fail-on-error'
  ]
  const entries = (requests ?? []).map((snapshot) => generateHurlEntry(snapshot))
  if (!entries.length) return `${header.join('\n')}\n`
  return `${header.join('\n')}\n\n${entries.join('\n\n')}\n`
}
