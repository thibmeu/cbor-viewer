import { decode as decodeCbor } from 'cborg'
import { decode as decodeDagCbor } from '@ipld/dag-cbor'
import { encode as encodeDagJson } from '@ipld/dag-json'

const CBOR = 'application/cbor'
const DAG_CBOR = 'application/vnd.ipld.dag-cbor'
const MAX_BYTES = 16 * 1024 * 1024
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
  const json = JSON.stringify(value, (_, item) =>
    typeof item === 'bigint' ? item.toString() : item,
  )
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
  function finish(output) {
    try {
      filter.write(output)
    } catch (error) {
      console.warn('Could not write CBOR view', error)
    }
    try {
      filter.close()
    } catch (error) {
      console.warn('Could not close CBOR stream', error)
    }
  }

  filter.onerror = () => {
    chunks.length = 0
  }
  filter.ondata = ({ data }) => {
    size += data.byteLength
    if (size > MAX_BYTES) {
      chunks.length = 0
      filter.ondata = filter.onstop = null
      finish(encodeJson({ error: 'CBOR document exceeds the 16 MiB viewer limit' }))
      return
    }
    chunks.push(new Uint8Array(data))
  }
  filter.onstop = async () => {
    const options = await settings
    // Navigation may have been cancelled while storage was pending.
    if (filter.status !== 'finishedtransferringdata') return
    try {
      const bytes = joinChunks(chunks, size)
      chunks.length = 0
      finish(convert(bytes, type, options))
    } catch (error) {
      // Firefox has already received the JSON content type.
      finish(encodeJson({ error: 'Could not convert CBOR to JSON', message: error.message }))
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
