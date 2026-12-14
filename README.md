# CBOR Viewer for Firefox

Open a [CBOR](https://cbor.io/) or [DAG-CBOR](https://ipld.io/docs/codecs/known/dag-cbor/) URL in Firefox to view the response as JSON.

The extension converts top-level HTTP and HTTPS documents with status 200 and media type `application/cbor` or `application/vnd.ipld.dag-cbor`. Fetches, embedded resources, and responses marked as attachments keep their original bytes.

The toolbar popup lets you choose the decoder and encoder. Auto tries the decoder matching the media type first, then the other decoder. It prefers [DAG-JSON](https://ipld.io/docs/codecs/known/dag-json/) for output and falls back to plain JSON. Unsupported or malformed documents display a JSON error. The viewer buffers up to 16 MiB per document and displays a size error for larger responses. Plain JSON output preserves integers outside the safe JavaScript range as decimal strings.

## Development

Use Node.js 24 and npm. Packaging also requires the `zip` command.

```sh
npm ci
npm test
npm run lint  # Oxlint and Oxfmt checks
npm run fmt   # apply formatting
npm run build
npm run bundle
```

Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on**, and select `manifest.json` after building. You can also load `web-ext-artifacts/cbor_viewer.zip` or a ZIP from [Releases](https://github.com/thibmeu/cbor-viewer/releases) this way.
