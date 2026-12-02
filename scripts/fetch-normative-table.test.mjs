import assert from 'node:assert/strict';
import test from 'node:test';
import { validateArguments, requestOfficialJson } from './fetch-normative-table.mjs';

const validArgs = {
  table: 'classTrib',
  version: '1.71',
  'published-at': '2026-10-30',
  'technical-note-version': '1.71',
  cert: './certs/client.crt',
  key: './certs/client.key',
  out: './artifacts/cclasstrib-v1.71.json',
};

test('accepts the official cClassTrib API table configuration', () => {
  assert.equal(validateArguments({ ...validArgs }).table, 'classTrib');
});

test('accepts the official cCredPres API table configuration', () => {
  assert.equal(validateArguments({ ...validArgs, table: 'credPresumido', version: '1.70' }).table, 'credPresumido');
});

test('rejects unknown table identifiers', () => {
  assert.throws(() => validateArguments({ ...validArgs, table: 'unknown' }), /classTrib or credPresumido/);
});

test('rejects impossible publication dates', () => {
  assert.throws(() => validateArguments({ ...validArgs, 'published-at': '2026-02-30' }), /valid calendar date/);
});

test('rejects incomplete mTLS configuration', () => {
  const { cert, ...incomplete } = validArgs;
  assert.throws(() => validateArguments(incomplete), /--cert/);
});

test('refuses endpoints outside the official SVRS API host', async () => {
  await assert.rejects(
    requestOfficialJson({
      endpoint: 'https://example.com/api/v1/consultas/classTrib',
      cert: Buffer.from('not-a-certificate'),
      key: Buffer.from('not-a-key'),
    }),
    /official SVRS Conformidade Fácil/,
  );
});

test('refuses HTTP even when hostname matches', async () => {
  await assert.rejects(
    requestOfficialJson({
      endpoint: 'http://cff.svrs.rs.gov.br/api/v1/consultas/classTrib',
      cert: Buffer.from('not-a-certificate'),
      key: Buffer.from('not-a-key'),
    }),
    /official SVRS Conformidade Fácil/,
  );
});
