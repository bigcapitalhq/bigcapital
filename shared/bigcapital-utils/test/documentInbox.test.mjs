import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inboxPrefixLimit, parseInboxAlias } from '../dist/index.mjs';

const suffix = '0123456789abcdef'.repeat(2);

/** Keep the generated portion intact even when the prefix contains separators. */
test('parses default and customized document addresses', () => {
  for (const prefix of ['docs', 'invoices', 'ny.ap-team_2', 'a'.repeat(31)]) {
    assert.deepEqual(parseInboxAlias(prefix + '-' + suffix), {
      prefix,
      suffix,
    });
  }
  assert.equal(inboxPrefixLimit('inbox.example.org'), 31);
  assert.equal(inboxPrefixLimit('a'.repeat(216)), 4);
});

/** Refuse empty names, ambiguous separators and invalid random suffixes. */
test('rejects malformed document aliases', () => {
  for (const prefix of [
    '',
    'a@b',
    'a b',
    '.abc',
    'a..b',
    'end-',
    'a'.repeat(32),
  ]) {
    assert.equal(parseInboxAlias(prefix + '-' + suffix), undefined);
  }
  for (const alias of [
    suffix,
    'docs-' + suffix.slice(1),
    'docs-' + suffix + '0',
    'docs-' + 'g'.repeat(32),
  ]) {
    assert.equal(parseInboxAlias(alias), undefined);
  }
});
