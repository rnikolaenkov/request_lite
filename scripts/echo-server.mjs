// Локальный echo-сервер для ручного e2e.
// Запуск: node scripts/echo-server.mjs  →  http://localhost:4545
// GET /ping отвечает "pong", любой другой запрос — JSON-эхо (метод, путь, заголовки, тело).
// POST /echo/multipart разбирает multipart/form-data по boundary и отвечает сводкой частей
// (имя поля, значение или filename, байты файла с hex-фрагментом) — проверка файловых частей.
import { createServer } from 'node:http'

const PORT = 4545

// Разбор multipart-тела по boundary (без зависимостей): части от --boundary до --boundary,
// заголовки до \r\n\r\n, дальше байты части. Сводка: текстовые части — value (utf8),
// файловые — filename, размер и hex первых байтов.
function parseMultipart(buffer, contentType) {
  const boundaryMatch = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(String(contentType ?? ''))
  if (!boundaryMatch) return { error: 'в Content-Type нет boundary' }
  const boundary = boundaryMatch[1] || boundaryMatch[2]
  const delimiter = Buffer.from(`--${boundary}`)
  const fields = []
  let start = buffer.indexOf(delimiter)
  while (start !== -1) {
    const lineEnd = buffer.indexOf('\r\n', start)
    if (lineEnd === -1) break
    // `--boundary--` — финальный разделитель: конец данных.
    if (buffer.subarray(lineEnd + 2, lineEnd + 4).toString('utf8') === '--') break
    const headEnd = buffer.indexOf('\r\n\r\n', lineEnd)
    if (headEnd === -1) break
    const headers = buffer.subarray(lineEnd + 2, headEnd).toString('utf8')
    const disposition = /content-disposition:\s*form-data;\s*(.+)/i.exec(headers)?.[1] ?? ''
    const name = /name="((?:[^"\\]|\\.)*)"/i.exec(disposition)?.[1]?.replace(/\\(["\\])/g, '$1') ?? ''
    const filename = /filename="((?:[^"\\]|\\.)*)"/i.exec(disposition)?.[1]?.replace(/\\(["\\])/g, '$1')
    const next = buffer.indexOf(delimiter, headEnd + 4)
    if (next === -1) break
    const part = buffer.subarray(headEnd + 4, next - 2) // \r\n перед следующим boundary
    const field = { name }
    if (filename !== undefined) {
      field.filename = filename
      field.bytes = part.byteLength
      field.hex = part.subarray(0, 32).toString('hex')
    } else {
      field.value = part.toString('utf8')
    }
    fields.push(field)
    start = next
  }
  return { fields }
}

const server = createServer((req, res) => {
  const chunks = []
  req.on('data', (chunk) => chunks.push(chunk))
  req.on('end', () => {
    const body = Buffer.concat(chunks)

    if (req.url === '/ping') {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('pong')
      return
    }

    if (req.url === '/echo/multipart') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(
        JSON.stringify(
          {
            method: req.method,
            url: req.url,
            contentType: req.headers['content-type'] ?? null,
            ...parseMultipart(body, req.headers['content-type'])
          },
          null,
          2
        )
      )
      return
    }

    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(
      JSON.stringify(
        {
          method: req.method,
          url: req.url,
          headers: req.headers,
          body: body === '' ? null : body
        },
        null,
        2
      )
    )
  })
})

server.listen(PORT, () => {
  console.log(`Echo-сервер запущен: http://localhost:${PORT}`)
  console.log('Примеры: curl http://localhost:4545/ping | curl -X POST -d \'{"a":1}\' http://localhost:4545/echo | curl -F "f=@файл" -F "note=текст" http://localhost:4545/echo/multipart')
})
