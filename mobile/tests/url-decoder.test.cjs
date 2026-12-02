const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const query = require('query-string');
const decode = require('decode-uri-component');

test('Expo query parser preserves Korean, repeated values and malformed UTF-8', () => {
  assert.equal(query.parse('name=%EC%97%AA%EB%AA%A8%EB%B6%81&cid=22901979').name, '엪모북');
  assert.deepEqual(query.parse('reason=SPAM&reason=OTHER').reason, ['SPAM', 'OTHER']);
  assert.equal(query.parse('q=%C2%A9%FF').q, '©%FF');
  assert.equal(decode('%C2'), '�');
  assert.throws(() => decode(42), TypeError);
});

test('security fix matches the verified upstream source except its CommonJS export', () => {
  const local = fs.readFileSync(path.resolve(__dirname, '../vendor/decode-uri-component/index.cjs'), 'utf8');
  const original = local.replace('module.exports = function decodeUriComponent', 'export default function decodeUriComponent');
  assert.equal(require('node:crypto').createHash('sha256').update(original).digest('hex'), '9401353df38f8010ad7035fe8d666bce6a4902bc1cff809afc4ab23fa2e0bdaa');
});

test('installed Expo Router parses card routes and Korean query parameters with the patched decoder', () => {
  const { getStateFromPath } = require('../node_modules/expo-router/build/react-navigation/core/getStateFromPath.js');
  const state = getStateFromPath('/player/22901979?name=%EC%97%AA%EB%AA%A8%EB%B6%81', {
    screens: { Player: { path: 'player/:cid', parse: { cid: Number } } },
  });
  assert.equal(state.routes[0].name, 'Player');
  assert.equal(state.routes[0].params.cid, 22901979);
  assert.equal(state.routes[0].params.name, '엪모북');
});

test('malformed URL query terminates within bounded time in a separate process', () => {
  execFileSync(process.execPath, ['-e', `
    const q=require('query-string');
    const value='%EF'.repeat(10000);
    const parsed=q.parse('q='+value);
    if(parsed.q!==value) process.exit(1);
  `], { cwd: path.resolve(__dirname, '..'), timeout: 3000 });
});
