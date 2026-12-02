import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { validateArguments, requestOfficialJson, writeArtifactBundle } from './fetch-normative-table.mjs';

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
  assert.throws(
    () => requestOfficialJson({
      endpoint: 'https://example.com/api/v1/consultas/classTrib',
      cert: Buffer.from('not-a-certificate'),
      key: Buffer.from('not-a-key'),
    }),
    /official SVRS Conformidade Fácil/,
  );
});

test('refuses HTTP even when hostname matches', async () => {
  assert.throws(
    () => requestOfficialJson({
      endpoint: 'http://cff.svrs.rs.gov.br/api/v1/consultas/classTrib',
      cert: Buffer.from('not-a-certificate'),
      key: Buffer.from('not-a-key'),
    }),
    /official SVRS Conformidade Fácil/,
  );
});

test('publishes artifact and manifest as a consistent pair', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'normative-bundle-'));
  try {
    const outputPath = join(directory, 'table.json');
    const bytes = Buffer.from('[{"code":"A"}]');
    const manifest = { sha256: 'test-hash', byteLength: bytes.length };
    const result = await writeArtifactBundle({ outputPath, bytes, manifest });

    assert.deepEqual(await readFile(outputPath), bytes);
    assert.deepEqual(JSON.parse(await readFile(result.manifestPath, 'utf8')), manifest);
    assert.deepEqual((await readdir(directory)).sort(), ['table.json', 'table.json.manifest.json']);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('rolls back the artifact when the manifest destination already exists', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'normative-bundle-'));
  try {
    const outputPath = join(directory, 'table.json');
    const manifestPath = `${outputPath}.manifest.json`;
    const existingManifest = Buffer.from('keep-existing-manifest');
    await writeFile(manifestPath, existingManifest);

    await assert.rejects(
      writeArtifactBundle({
        outputPath,
        bytes: Buffer.from('new-artifact'),
        manifest: { sha256: 'new' },
      }),
      { code: 'EEXIST' },
    );

    await assert.rejects(readFile(outputPath), { code: 'ENOENT' });
    assert.deepEqual(await readFile(manifestPath), existingManifest);
    assert.deepEqual((await readdir(directory)), ['table.json.manifest.json']);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('does not overwrite an existing artifact destination', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'normative-bundle-'));
  try {
    const outputPath = join(directory, 'table.json');
    const existingArtifact = Buffer.from('keep-existing-artifact');
    await writeFile(outputPath, existingArtifact);

    await assert.rejects(
      writeArtifactBundle({
        outputPath,
        bytes: Buffer.from('new-artifact'),
        manifest: { sha256: 'new' },
      }),
      { code: 'EEXIST' },
    );

    assert.deepEqual(await readFile(outputPath), existingArtifact);
    await assert.rejects(readFile(`${outputPath}.manifest.json`), { code: 'ENOENT' });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('allows only one concurrent publisher for the same artifact pair', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'normative-bundle-'));
  try {
    const outputPath = join(directory, 'table.json');
    const attempts = await Promise.allSettled([
      writeArtifactBundle({ outputPath, bytes: Buffer.from('first'), manifest: { owner: 'first' } }),
      writeArtifactBundle({ outputPath, bytes: Buffer.from('second'), manifest: { owner: 'second' } }),
    ]);

    assert.equal(attempts.filter((item) => item.status === 'fulfilled').length, 1);
    assert.equal(attempts.filter((item) => item.status === 'rejected').length, 1);
    const artifact = await readFile(outputPath, 'utf8');
    const manifest = JSON.parse(await readFile(`${outputPath}.manifest.json`, 'utf8'));
    assert.equal(manifest.owner, artifact);
    assert.deepEqual((await readdir(directory)).sort(), ['table.json', 'table.json.manifest.json']);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('rejects a manifest whose digest or byte length does not match the artifact', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'normative-bundle-'));
  try {
    const outputPath = join(directory, 'table.json');
    const bytes = Buffer.from('authoritative-bytes');

    await assert.rejects(
      writeArtifactBundle({
        outputPath,
        bytes,
        manifest: { sha256: 'incorrect-digest', byteLength: bytes.length },
      }),
      /integrity metadata does not match/,
    );
    await assert.deepEqual(await readdir(directory), []);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('rejects an empty artifact before creating temporary files', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'normative-bundle-'));
  try {
    await assert.rejects(
      writeArtifactBundle({
        outputPath: join(directory, 'table.json'),
        bytes: Buffer.alloc(0),
        manifest: { sha256: '', byteLength: 0 },
      }),
      /non-empty Buffer/,
    );
    assert.deepEqual(await readdir(directory), []);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
