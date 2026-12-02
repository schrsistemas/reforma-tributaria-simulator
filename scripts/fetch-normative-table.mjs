#!/usr/bin/env node
import { createWriteStream } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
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
    if (!args[key]) throw new Error(`Missing required argument --${key}`);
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

export function requestOfficialJson({ endpoint, cert, key, timeoutMs = REQUEST_TIMEOUT_MS, maxBytes = MAX_RESPONSE_BYTES }) {
  const url = new URL(endpoint);
  if (url.protocol !== 'https:' || url.hostname !== 'cff.svrs.rs.gov.br') {
    throw new Error('Only the official SVRS Conformidade Fácil HTTPS endpoint is permitted');
  }

  return new Promise((resolvePromise, rejectPromise) => {
    const request = get(url, { cert, key, headers: { accept: 'application/json' } }, (response) => {
      if (response.statusCode !== 200) {
        response.resume();
        rejectPromise(new Error(`Official endpoint returned HTTP ${response.statusCode ?? 'unknown'}`));
        return;
      }
      const contentType = String(response.headers['content-type'] ?? '').toLowerCase();
      if (!contentType.includes('application/json')) {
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
      response.on('error', rejectPromise);
    });
    request.setTimeout(timeoutMs, () => request.destroy(new Error('Official endpoint request timed out')));
    request.on('error', rejectPromise);
  });
}

export async function fetchOfficialTable(args) {
  validateArguments(args);
  const cert = await readFile(resolve(args.cert));
  const key = await readFile(resolve(args.key));
  const endpoint = ENDPOINTS[args.table];
  const bytes = await requestOfficialJson({ endpoint, cert, key });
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

  await mkdir(dirname(outputPath), { recursive: true });
  await pipeline(
    async function* () { yield bytes; },
    createWriteStream(outputPath, { flags: 'wx' }),
  );
  await pipeline(
    async function* () { yield Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`); },
    createWriteStream(manifestPath, { flags: 'wx' }),
  );

  return { outputPath, manifestPath, manifest, recordRootType: Array.isArray(parsed) ? 'array' : 'object' };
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
