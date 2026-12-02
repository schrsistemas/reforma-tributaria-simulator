#!/usr/bin/env node
import { mkdir, readFile, writeFile, link, unlink } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { get } from 'node:https';
import { pathToFileURL } from 'node:url';
import { createArtifactManifest } from './normative-artifact-manifest.mjs';

const ENDPOINTS = Object.freeze({
  classTrib: 'https://cff.svrs.rs.gov.br/api/v1/consultas/classTrib',
  credPresumido: 'https://cff.svrs.rs.gov.br/api/v1/consultas/credPresumido',
});
const MAX_RESPONSE_BYTES = 5 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 20_000;

function parseArguments(argv) {
  const result = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith('--')) throw new Error(`Unexpected argument: ${token}`);
    const key = token.slice(2);
    if (result[key] !== undefined) throw new Error(`Duplicate argument: ${token}`);
    const value = argv[index + 1];
    if (!value || value.startsWith('--')) throw new Error(`Missing value for ${token}`);
    result[key] = value;
    index += 1;
  }
  return result;
}

export function validateArguments(args) {
  for (const key of ['table', 'version', 'published-at', 'technical-note-version', 'cert', 'key', 'out']) {
    if (typeof args[key] !== 'string' || args[key].trim() === '') {
      throw new Error(`Missing required argument --${key}`);
    }
  }
  if (!Object.hasOwn(ENDPOINTS, args.table)) {
    throw new Error('Table must be classTrib or credPresumido');
  }
  const publicationDate = args['published-at'];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(publicationDate)) {
    throw new Error('--published-at must use YYYY-MM-DD');
  }
  const parsedDate = new Date(`${publicationDate}T00:00:00.000Z`);
  if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== publicationDate) {
    throw new Error('--published-at is not a valid calendar date');
  }
  return args;
}

export function requestOfficialJson({ endpoint, cert, key, timeoutMs = REQUEST_TIMEOUT_MS, maxBytes = MAX_RESPONSE_BYTES, httpsGet = get }) {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) {
    throw new Error('timeoutMs must be a positive safe integer');
  }
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) {
    throw new Error('maxBytes must be a positive safe integer');
  }
  if (!Buffer.isBuffer(cert) || cert.length === 0 || !Buffer.isBuffer(key) || key.length === 0) {
    throw new Error('Non-empty mTLS certificate and private key buffers are required');
  }
  const url = new URL(endpoint);
  if (url.protocol !== 'https:' || !Object.values(ENDPOINTS).includes(url.toString())) {
    throw new Error('Only the fixed official SVRS Conformidade Fácil HTTPS endpoints are permitted');
  }

  return new Promise((resolvePromise, rejectPromise) => {
    const request = httpsGet(url, { cert, key, headers: { accept: 'application/json' } }, (response) => {
      // Attach the stream error handler before any early rejection/resume path.
      response.on('error', rejectPromise);
      if (response.statusCode !== 200) {
        response.resume();
        rejectPromise(new Error(`Official endpoint returned HTTP ${response.statusCode ?? 'unknown'}`));
        return;
      }
      const contentType = String(response.headers['content-type'] ?? '')
        .split(';', 1)[0]
        .trim()
        .toLowerCase();
      if (contentType !== 'application/json') {
        response.resume();
        rejectPromise(new Error('Official endpoint did not return application/json'));
        return;
      }
      const chunks = [];
      let size = 0;
      response.on('data', (chunk) => {
        size += chunk.length;
        if (size > maxBytes) {
          request.destroy(new Error('Official response exceeded the configured size limit'));
          return;
        }
        chunks.push(chunk);
      });
      response.on('end', () => resolvePromise(Buffer.concat(chunks)));
    });
    request.setTimeout(timeoutMs, () => request.destroy(new Error('Official endpoint request timed out')));
    request.on('error', rejectPromise);
  });
}

export async function writeArtifactBundle({ outputPath, bytes, manifest }) {
  if (typeof outputPath !== 'string' || outputPath.trim() === '') {
    throw new Error('outputPath must be a non-empty string');
  }
  if (!Buffer.isBuffer(bytes) || bytes.length === 0) {
    throw new Error('Artifact bytes must be a non-empty Buffer');
  }
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new Error('manifest must be an object');
  }
  const actualSha256 = createHash('sha256').update(bytes).digest('hex');
  if (manifest.sha256 !== actualSha256 || manifest.byteLength !== bytes.length) {
    throw new Error('Manifest integrity metadata does not match artifact bytes');
  }

  const manifestPath = `${outputPath}.manifest.json`;
  const suffix = `.tmp-${randomUUID()}`;
  const artifactTempPath = `${outputPath}${suffix}`;
  const manifestTempPath = `${manifestPath}${suffix}`;
  let artifactPublished = false;

  try {
    // Temporary files are created beside their destinations so hard-link publication
    // remains atomic on the same filesystem and never overwrites an existing file.
    await writeFile(artifactTempPath, bytes, { flag: 'wx' });
    await writeFile(manifestTempPath, `${JSON.stringify(manifest, null, 2)}\n`, { flag: 'wx' });

    await link(artifactTempPath, outputPath);
    artifactPublished = true;
    await link(manifestTempPath, manifestPath);

    return { outputPath, manifestPath };
  } catch (error) {
    // If the second publication fails, roll back only the artifact link created here.
    if (artifactPublished) await unlink(outputPath).catch(() => {});
    throw error;
  } finally {
    await Promise.all([
      unlink(artifactTempPath).catch(() => {}),
      unlink(manifestTempPath).catch(() => {}),
    ]);
  }
}

export async function fetchOfficialTable(args, dependencies = {}) {
  validateArguments(args);
  const readFileFn = dependencies.readFile ?? readFile;
  const requestJsonFn = dependencies.requestJson ?? requestOfficialJson;
  const mkdirFn = dependencies.mkdir ?? mkdir;
  const writeBundleFn = dependencies.writeBundle ?? writeArtifactBundle;
  const nowFn = dependencies.now ?? (() => new Date());
  const cert = await readFileFn(resolve(args.cert));
  const key = await readFileFn(resolve(args.key));
  if (cert.length === 0 || key.length === 0) {
    throw new Error('Configured mTLS certificate and private key files must not be empty');
  }
  const endpoint = ENDPOINTS[args.table];
  const bytes = await requestJsonFn({ endpoint, cert, key });
  let parsed;
  try {
    parsed = JSON.parse(bytes.toString('utf8'));
  } catch {
    throw new Error('Official endpoint returned invalid JSON; artifact was not written');
  }
  if (parsed === null || (typeof parsed !== 'object')) {
    throw new Error('Official endpoint returned an unexpected JSON root value');
  }

  const outputPath = resolve(args.out);
  const manifestPath = `${outputPath}.manifest.json`;
  const retrievedAt = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const tableId = args.table === 'classTrib' ? 'cClassTrib' : 'cCredPres';
  const manifest = createArtifactManifest({
    bytes,
    fileName: outputPath,
    tableId,
    tableVersion: args.version,
    technicalNote: 'IT 2025.002',
    technicalNoteVersion: args['technical-note-version'],
    publishedAt: args['published-at'],
    sourceUrl: endpoint,
    retrievedAt,
  });

  await mkdirFn(dirname(outputPath), { recursive: true });
  const { manifestPath: publishedManifestPath } = await writeBundleFn({
    outputPath,
    bytes,
    manifest,
  });

  return { outputPath, manifestPath: publishedManifestPath, manifest, recordRootType: Array.isArray(parsed) ? 'array' : 'object' };
}

async function main() {
  try {
    const args = parseArguments(process.argv.slice(2));
    const result = await fetchOfficialTable(args);
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } catch (error) {
    process.stderr.write(`fetch-normative-table: ${error.message}\n`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main();
}
