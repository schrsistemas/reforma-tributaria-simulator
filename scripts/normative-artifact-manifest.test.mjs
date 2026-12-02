import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { buildManifestFromFile, createArtifactManifest } from './normative-artifact-manifest.mjs';

const validInput = {
  bytes: Buffer.from('official-source-artifact-bytes'),
  fileName: 'Tabela IT 2025.002 v.1.71 - cClassTrib.xlsx',
  tableId: 'cClassTrib',
  tableVersion: '1.71',
  technicalNote: 'IT 2025.002',
  technicalNoteVersion: '1.71',
  publishedAt: '2026-10-30',
  sourceUrl: 'https://www.nfe.fazenda.gov.br/PORTAL/documentos/tabela.xlsx',
  retrievedAt: '2026-12-02T12:00:00Z',
};

test('creates a reproducible SHA-256 manifest without parsing or modifying the source bytes', () => {
  const manifest = createArtifactManifest(validInput);
  assert.equal(manifest.sha256, createHash('sha256').update(validInput.bytes).digest('hex'));
  assert.equal(manifest.byteLength, validInput.bytes.length);
  assert.equal(manifest.tableId, 'cClassTrib');
  assert.equal(manifest.tableVersion, '1.71');
  assert.equal(manifest.parserStatus, 'NOT_PARSED');
  assert.equal(manifest.fileName, validInput.fileName);
});

test('rejects non-official source hosts', () => {
  assert.throws(
    () => createArtifactManifest({ ...validInput, sourceUrl: 'https://example.com/table.xlsx' }),
    /allow-listed official/,
  );
});

test('rejects invalid publication dates', () => {
  assert.throws(
    () => createArtifactManifest({ ...validInput, publishedAt: '2026-02-30' }),
    /valid calendar date/,
  );
});

test('rejects empty artifacts', () => {
  assert.throws(
    () => createArtifactManifest({ ...validInput, bytes: Buffer.alloc(0) }),
    /non-empty Buffer/,
  );
});

test('builds a manifest from a local source artifact', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'normative-artifact-'));
  try {
    const path = join(directory, 'cclasstrib.xlsx');
    await writeFile(path, validInput.bytes);
    const manifest = await buildManifestFromFile({
      file: path,
      table: 'cClassTrib',
      version: '1.71',
      'technical-note': 'IT 2025.002',
      'technical-note-version': '1.71',
      'published-at': '2026-10-30',
      'source-url': validInput.sourceUrl,
      'retrieved-at': validInput.retrievedAt,
    });
    assert.equal(manifest.sha256, createHash('sha256').update(await readFile(path)).digest('hex'));
    assert.equal(manifest.fileName, 'cclasstrib.xlsx');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});


test('rejects timestamps without an explicit UTC Z suffix', () => {
  assert.throws(
    () => createArtifactManifest({ ...validInput, retrievedAt: '2026-12-02T12:00:00-03:00' }),
    /UTC timestamp ending in Z/,
  );
});

test('rejects malformed UTC timestamps', () => {
  assert.throws(
    () => createArtifactManifest({ ...validInput, retrievedAt: '2026-12-02 12:00:00Z' }),
    /UTC timestamp ending in Z/,
  );
});

test('rejects a non-HTTPS official-host URL', () => {
  assert.throws(
    () => createArtifactManifest({ ...validInput, sourceUrl: 'http://www.nfe.fazenda.gov.br/table.xlsx' }),
    /allow-listed official/,
  );
});


test('creates a JSON manifest for the official Conformidade Fácil API', () => {
  const manifest = createArtifactManifest({
    ...validInput,
    fileName: 'cclasstrib-v1.71.json',
    sourceUrl: 'https://cff.svrs.rs.gov.br/api/v1/consultas/classTrib',
  });
  assert.equal(manifest.sourceId, 'svrs-conformidade-facil');
  assert.equal(manifest.mediaType, 'application/json');
});

test('rejects unsupported artifact extensions', () => {
  assert.throws(
    () => createArtifactManifest({ ...validInput, fileName: 'table.csv' }),
    /Only XLSX and JSON/,
  );
});
