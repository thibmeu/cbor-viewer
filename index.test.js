import assert from 'node:assert/strict'
import { test, mock } from 'node:test'

const addListener = mock.fn()
const filterResponseData = mock.fn(() => ({ write: mock.fn(), close: mock.fn() }))
const get = mock.fn(async () => ({}))
globalThis.browser = {
  webRequest: { onHeadersReceived: { addListener }, filterResponseData },
  storage: { local: { get } },
}
await import('./index.js')
const [viewResponse, scope] = addListener.mock.calls[0].arguments

function request(type, overrides) {
  return {
    requestId: '1',
    url: 'https://example.org/data',
    method: 'GET',
    statusCode: 200,
    responseHeaders: [
      { name: 'Content-Type', value: type },
      { name: 'Content-Length', value: '2' },
      { name: 'Other', binaryValue: [1] },
    ],
    ...overrides,
  }
}

async function finish(filter, ...chunks) {
  for (const chunk of chunks) filter.ondata({ data: Uint8Array.from(chunk).buffer })
  await filter.onstop()
  assert.equal(filter.close.mock.callCount(), 1)
  assert.equal(filter.write.mock.callCount(), 1)
  return JSON.parse(new TextDecoder().decode(filter.write.mock.calls[0].arguments[0]))
}

test('only top-level documents are eligible and unrelated responses create no filter', () => {
  assert.deepEqual(scope.types, ['main_frame'])
  const download = request('application/cbor')
  download.responseHeaders.push({ name: 'Content-Disposition', value: 'Attachment; filename=test' })
  const before = filterResponseData.mock.callCount()
  for (const details of [
    download,
    request('text/html'),
    request('application/cbor-seq'),
    request('application/vnd.ipld.dag-cbor-extra'),
    request('application/cbor', { statusCode: 206 }),
    request('application/cbor', { method: 'HEAD' }),
    request(undefined),
  ]) {
    assert.equal(viewResponse(details), undefined)
  }
  assert.equal(filterResponseData.mock.callCount(), before)
})

test('concurrent responses for one URL keep separate chunks and headers', async () => {
  const { responseHeaders } = viewResponse(request('Application/CBOR; charset=binary'))
  assert.deepEqual(responseHeaders, [
    { name: 'Content-Type', value: 'application/json' },
    { name: 'Other', binaryValue: [1] },
  ])
  const first = filterResponseData.mock.calls.at(-1).result
  first.ondata({ data: Uint8Array.of(0x82, 1).buffer })
  viewResponse(request('application/vnd.ipld.dag-cbor', { requestId: '2' }))
  const second = filterResponseData.mock.calls.at(-1).result
  assert.equal(await finish(second, [0xf5]), true)
  assert.deepEqual(await finish(first, [2]), [1, 2])
  assert.equal(viewResponse(request('text/html')), undefined)
})

async function convert(bytes, settings = {}) {
  get.mock.mockImplementationOnce(async () => settings)
  viewResponse(request('application/cbor'))
  return finish(filterResponseData.mock.calls.at(-1).result, bytes)
}

test('automatic and explicit codecs handle byte strings and non-canonical integers', async () => {
  assert.deepEqual(await convert([0x41, 1]), { '/': { bytes: 'AQ' } })
  assert.deepEqual(await convert([0x41, 1], { 'encode-method': 'json' }), { 0: 1 })
  assert.equal(await convert([0x18, 1], { 'decode-method': 'cbor' }), 1)
  assert.ok((await convert([0x18, 1], { 'decode-method': 'dag-cbor' })).error)
})

test('invalid and empty input return a JSON error and close the stream', async () => {
  for (const bytes of [[], [0xff], [0x82, 1]]) {
    assert.equal((await convert(bytes)).error, 'Could not convert CBOR to JSON')
  }
})
