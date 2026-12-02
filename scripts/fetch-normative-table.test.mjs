import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { validateArguments, requestOfficialJson, writeArtifactBundle } from './fetch-normative-table.mjs';


function createMockHttpsGet({ statusCode = 200, contentType = 'application/json; charset=utf-8', chunks = [], timeout = false } = {}) {
  let timeoutHandler;
  let captured;
  const httpsGet = (url, options, callback) => {
    captured = { url, options };
    const request = new EventEmitter();
    let destroyed = false;
    request.setTimeout = (_milliseconds, handler) => { timeoutHandler = handler; };
    request.destroy = (error) => {
      if (destroyed) return request;
      destroyed = true;
      queueMicrotask(() => request.emit('error', error));
      return request;
    };
    const response = new EventEmitter();
    response.statusCode = statusCode;
    response.headers = { 'content-type': contentType };
    response.resume = () => {};
    callback(response);
    queueMicrotask(() => {
      if (timeout) {
        timeoutHandler?.();
        return;
      }
      for (const chunk of chunks) {
        if (destroyed) return;
        response.emit('data', Buffer.from(chunk));
      }
      if (!destroyed) response.emit('end');
    });
    return request;
  };
  return { httpsGet, getCaptured: () => captured };
}

function buildTestManifest(bytes, extra = {}) {
  return {
    byteLength: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    ...extra,
  };
}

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

test('refuses unregistered paths on the official SVRS hostname', () => {
  assert.throws(
    () => requestOfficialJson({
      endpoint: 'https://cff.svrs.rs.gov.br/unregistered/path',
      cert: Buffer.from('cert'),
      key: Buffer.from('key'),
    }),
    /fixed official SVRS/,
  );
});

test('rejects empty mTLS material before opening a request', () => {
  const mock = createMockHttpsGet({ chunks: ['{}'] });
  assert.throws(
    () => requestOfficialJson({
      endpoint: 'https://cff.svrs.rs.gov.br/api/v1/consultas/classTrib',
      cert: Buffer.alloc(0),
      key: Buffer.from('key'),
      httpsGet: mock.httpsGet,
    }),
    /Non-empty mTLS/,
  );
  assert.equal(mock.getCaptured(), undefined);
});

test('rejects whitespace-only required argument values', () => {
  assert.throws(
    () => validateArguments({ ...validArgs, version: '   ' }),
    /--version/,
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
    const manifest = buildTestManifest(bytes);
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
        manifest: buildTestManifest(Buffer.from('new-artifact')),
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
        manifest: buildTestManifest(Buffer.from('new-artifact')),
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
      writeArtifactBundle({
        outputPath,
        bytes: Buffer.from('first'),
        manifest: buildTestManifest(Buffer.from('first'), { owner: 'first' }),
      }),
      writeArtifactBundle({
        outputPath,
        bytes: Buffer.from('second'),
        manifest: buildTestManifest(Buffer.from('second'), { owner: 'second' }),
      }),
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

test('requests the fixed official endpoint with mTLS and accepts a valid JSON response', async () => {
  const mock = createMockHttpsGet({ chunks: ['{"items":[1,2]}'] });
  const cert = Buffer.from('test-certificate');
  const key = Buffer.from('test-private-key');
  const body = await requestOfficialJson({
    endpoint: 'https://cff.svrs.rs.gov.br/api/v1/consultas/classTrib',
    cert,
    key,
    httpsGet: mock.httpsGet,
  });

  assert.equal(body.toString('utf8'), '{"items":[1,2]}');
  const captured = mock.getCaptured();
  assert.equal(captured.url.hostname, 'cff.svrs.rs.gov.br');
  assert.equal(captured.options.cert, cert);
  assert.equal(captured.options.key, key);
  assert.equal(captured.options.headers.accept, 'application/json');
});

test('rejects redirects and all non-200 HTTP responses without following them', async () => {
  const mock = createMockHttpsGet({ statusCode: 302, contentType: 'text/html' });
  await assert.rejects(
    requestOfficialJson({
      endpoint: 'https://cff.svrs.rs.gov.br/api/v1/consultas/classTrib',
      cert: Buffer.from('cert'),
      key: Buffer.from('key'),
      httpsGet: mock.httpsGet,
    }),
    /HTTP 302/,
  );
});

test('rejects a successful response with a non-JSON content type', async () => {
  const mock = createMockHttpsGet({ contentType: 'text/html', chunks: ['<html/>'] });
  await assert.rejects(
    requestOfficialJson({
      endpoint: 'https://cff.svrs.rs.gov.br/api/v1/consultas/classTrib',
      cert: Buffer.from('cert'),
      key: Buffer.from('key'),
      httpsGet: mock.httpsGet,
    }),
    /application\/json/,
  );
});

test('accepts application/json with an optional charset parameter', async () => {
  const mock = createMockHttpsGet({ chunks: ['{"ok":true}'] });
  const bytes = await requestOfficialJson({
    endpoint: 'https://cff.svrs.rs.gov.br/api/v1/consultas/classTrib',
    cert: Buffer.from('cert'),
    key: Buffer.from('key'),
    httpsGet: mock.httpsGet,
  });
  assert.equal(bytes.toString('utf8'), '{"ok":true}');
});

test('rejects media types that only begin with application/json', async () => {
  const mock = createMockHttpsGet({ contentType: 'application/jsonp', chunks: ['{}'] });
  await assert.rejects(
    requestOfficialJson({
      endpoint: 'https://cff.svrs.rs.gov.br/api/v1/consultas/classTrib',
      cert: Buffer.from('cert'),
      key: Buffer.from('key'),
      httpsGet: mock.httpsGet,
    }),
    /did not return application\/json/,
  );
});

test('rejects invalid response limits before opening a request', async () => {
  const mock = createMockHttpsGet({ chunks: ['{}'] });
  await assert.rejects(
    requestOfficialJson({
      endpoint: 'https://cff.svrs.rs.gov.br/api/v1/consultas/classTrib',
      cert: Buffer.from('cert'),
      key: Buffer.from('key'),
      maxBytes: 0,
      httpsGet: mock.httpsGet,
    }),
    /maxBytes must be a positive safe integer/,
  );
  assert.equal(mock.getCaptured(), undefined);
});

test('rejects invalid timeout values before opening a request', async () => {
  const mock = createMockHttpsGet({ chunks: ['{}'] });
  await assert.rejects(
    requestOfficialJson({
      endpoint: 'https://cff.svrs.rs.gov.br/api/v1/consultas/classTrib',
      cert: Buffer.from('cert'),
      key: Buffer.from('key'),
      timeoutMs: -1,
      httpsGet: mock.httpsGet,
    }),
    /timeoutMs must be a positive safe integer/,
  );
  assert.equal(mock.getCaptured(), undefined);
});

test('aborts responses exceeding the configured byte limit', async () => {
  const mock = createMockHttpsGet({ chunks: ['1234', '5678'] });
  await assert.rejects(
    requestOfficialJson({
      endpoint: 'https://cff.svrs.rs.gov.br/api/v1/consultas/classTrib',
      cert: Buffer.from('cert'),
      key: Buffer.from('key'),
      maxBytes: 5,
      httpsGet: mock.httpsGet,
    }),
    /size limit/,
  );
});

test('rejects a request that reaches its configured timeout', async () => {
  const mock = createMockHttpsGet({ timeout: true });
  await assert.rejects(
    requestOfficialJson({
      endpoint: 'https://cff.svrs.rs.gov.br/api/v1/consultas/classTrib',
      cert: Buffer.from('cert'),
      key: Buffer.from('key'),
      timeoutMs: 1,
      httpsGet: mock.httpsGet,
    }),
    /timed out/,
  );
});
