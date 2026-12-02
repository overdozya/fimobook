# Expo 57 CommonJS compatibility

Source: npm decode-uri-component 0.5.0, Sam Verschueren, MIT.
https://github.com/SamVerschueren/decode-uri-component/releases/tag/v0.5.0

The only source change is `export default function` → `module.exports = function`.
The upstream bounded UTF-8 decoding security fix is preserved. query-string 7 uses
`require()` expecting a callable function, so overriding directly to the ESM release
breaks Expo Router. The root dependency/override routes all consumers through this
local package. Keep the original license. Remove this fork after a supported Expo
Router update provides a compatible patched decoder. Tests cover routing, malformed
input and correspondence with the upstream decoder.

Upstream index.js SHA-256: `9401353df38f8010ad7035fe8d666bce6a4902bc1cff809afc4ab23fa2e0bdaa`.
