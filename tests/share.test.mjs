import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeShare, decodeShare, payloadFromHash } from '../src/share.js';

const opts = { modelIds: ['suit', 'jet'], partCount: 16 };

test('round trip keeps unicode notes', () => {
  const view = { m: 'suit', e: 0.62, ry: 1.2, rx: -0.3, d: 0.9, p: 3, n: { Helmet: 'Check the visor café ✓' } };
  const out = decodeShare(encodeShare(view), opts);
  assert.deepEqual(out, view);
});

test('untrusted values are clamped or rejected', () => {
  const wild = encodeShare({ m: 'suit', e: 99, ry: 1e9, rx: 5, d: -4, p: 500, n: { a: 'x'.repeat(5000), b: 42 } });
  const out = decodeShare(wild, opts);
  assert.equal(out.e, 1); assert.equal(out.ry, 7); assert.equal(out.rx, 1.1);
  assert.equal(out.d, 0.5); assert.equal(out.p, -1);
  assert.equal(out.n.a.length, 400); assert.equal('b' in out.n, false);
  assert.equal(decodeShare(encodeShare({ m: 'nope' }), opts), null);
  assert.equal(decodeShare('%%%not-base64', opts), null);
  assert.equal(decodeShare(encodeShare([1, 2]), opts), null);
});

test('hash parsing', () => {
  assert.equal(payloadFromHash('#v=abc_-123'), 'abc_-123');
  assert.equal(payloadFromHash('#something'), null);
  assert.equal(payloadFromHash('#v=<script>'), null);
});
