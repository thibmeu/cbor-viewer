import { decode as decodeCbor } from 'cborg'
import { decode as decodeDagCbor } from '@ipld/dag-cbor'
import { encode as encodeDagJson } from '@ipld/dag-json'

const CBOR = 'application/cbor'
const DAG_CBOR = 'application/vnd.ipld.dag-cbor'
const encoder = new TextEncoder()

function decode(bytes, type, method) {
  if (method === 'cbor') return decodeCbor(bytes)
  if (method === 'dag-cbor') return decodeDagCbor(bytes)

  try {
    return type === DAG_CBOR ? decodeDagCbor(bytes) : decodeCbor(bytes)
  } catch {
    return type === DAG_CBOR ? decodeCbor(bytes) : decodeDagCbor(bytes)
  }
}

function encodeJson(value) {
  const json = JSON.stringify(value)
  if (json === undefined) throw new Error('Value cannot be represented as JSON')
  return encoder.encode(json)
}

function convert(bytes, type, settings) {
  const value = decode(bytes, type, settings['decode-method'])
  const method = settings['encode-method']
  if (method === 'json') return encodeJson(value)
  if (method === 'dag-json') return encodeDagJson(value)
  try {
    return encodeDagJson(value)
  } catch {
    return encodeJson(value)
  }
}

function joinChunks(chunks, size) {
  if (chunks.length === 1) return chunks[0]
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.length
  }
  return bytes
}

function viewResponse({ requestId, responseHeaders, statusCode, method }) {
  if (method === 'HEAD' || statusCode !== 200 || !responseHeaders) return
  const header = (name) => responseHeaders.find((h) => h.name.toLowerCase() === name)
  const contentType = header('content-type')
  const type = contentType?.value?.split(';', 1)[0].trim().toLowerCase()
  if (type !== CBOR && type !== DAG_CBOR) return
  if (/^\s*attachment\b/i.test(header('content-disposition')?.value)) return

  const filter = browser.webRequest.filterResponseData(requestId)
  const settings = browser.storage.local.get(['decode-method', 'encode-method']).catch(() => ({}))
  const chunks = []
  let size = 0
  filter.ondata = ({ data }) => {
    chunks.push(new Uint8Array(data))
    size += data.byteLength
  }
  filter.onstop = async () => {
    let output
    try {
      output = convert(joinChunks(chunks, size), type, await settings)
    } catch (error) {
      // Firefox has already received the JSON content type.
      output = encodeJson({ error: 'Could not convert CBOR to JSON', message: error.message })
    }
    try {
      filter.write(output)
    } finally {
      filter.close()
    }
  }

  contentType.value = 'application/json'
  return {
    responseHeaders: responseHeaders.filter((h) => h.name.toLowerCase() !== 'content-length'),
  }
}

browser.webRequest.onHeadersReceived.addListener(
  viewResponse,
  { urls: ['http://*/*', 'https://*/*'], types: ['main_frame'] },
  ['blocking', 'responseHeaders'],
)
