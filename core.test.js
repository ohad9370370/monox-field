import { test } from 'node:test';
import assert from 'node:assert/strict';
import { esc } from './core.js';

test('esc: בורח מכל תו מסוכן', () => {
  assert.equal(esc(`<img src=x onerror="a('b')">&`), '&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;');
});

test('esc: ריק ולא-מחרוזת', () => {
  assert.equal(esc(null), '');
  assert.equal(esc(undefined), '');
  assert.equal(esc(0), '0');
  assert.equal(esc('תאגיד א'), 'תאגיד א');
});
