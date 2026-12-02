#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const OFFICIAL_HOSTS = new Set([
  'www.nfe.fazenda.gov.br',
  'nfe.fazenda.gov.br',
  'dfe-portal.svrs.rs.gov.br',
  'cff.svrs.rs.gov.br',
  'www.cte.fazenda.gov.br',
  'cte.fazenda.gov.br',
]);

function assertIsoDate(value, field) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`${field} must use YYYY-MM-DD`);
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new Error(`${field} is not a valid calendar date`);
  }
}

function assertUtcTimestamp(value, field) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value)) {
    throw new Error(`${field} must be an ISO-8601 UTC timestamp ending in Z`);
  }
  assertIsoDate(value.slice(0, 10), \`\${field} date\`);
  if (Number.isNaN(Date.parse(value))) throw new Error(`${field} is invalid`);
}

export function createArtifactManifest({ bytes, fileName, tableId, tableVersion, technicalNote, technicalNoteVersion, publishedAt, sourceUrl, retrievedAt }) {
  if (!Buffer.isBuffer(bytes) || bytes.length === 0) {
    throw new Error('Artifact bytes must be a non-empty Buffer');
  }
  for (const [field, value] of Object.entries({ fileName, tableId, tableVersion, technicalNote, technicalNoteVersion, publishedAt, sourceUrl, retrievedAt })) {
    if (typeof value !== 'string' || value.trim() === '') throw new Error(`${field} is required`);
  }
  assertIsoDate(publishedAt, 'publishedAt');
  assertUtcTimestamp(retrievedAt, 'retrievedAt');

  const source = new URL(sourceUrl);
  if (source.protocol !== 'https:' || !OFFICIAL_HOSTS.has(source.hostname.toLowerCase())) {
    throw new Error('sourceUrl must use HTTPS and an allow-listed official fiscal-document host');
  }

  const extension = fileName.toLowerCase().split('.').pop();
  const mediaTypeByExtension = {
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    json: 'application/json',
  };
  const mediaType = mediaTypeByExtension[extension];
  if (!mediaType) throw new Error('Only XLSX and JSON normative artifacts are supported');

  return Object.freeze({
    schemaVersion: 1,
    sourceId: source.hostname.toLowerCase() === 'cff.svrs.rs.gov.br'
      ? 'svrs-conformidade-facil'
      : 'portal-nacional-nfe',
    sourceUrl: source.toString(),
    retrievedAt,
    publishedAt,
    technicalNote,
    technicalNoteVersion,
    tableId,
    tableVersion,
    fileName: basename(fileName),
    mediaType,
    byteLength: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    parserStatus: 'NOT_PARSED',
  });
}

function parseArguments(argv) {
  const values = {};
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    if (!key.startsWith('--')) throw new Error(`Unexpected argument: ${key}`);
    const name = key.slice(2);
    if (values[name] !== undefined) throw new Error(`Duplicate argument: ${key}`);
    const value = argv[index + 1];
    if (!value || value.startsWith('--')) throw new Error(`Missing value for ${key}`);
    values[name] = value;
    index += 1;
  }
  return values;
}

export async function buildManifestFromFile(args) {
  const required = ['file', 'table', 'version', 'technical-note', 'technical-note-version', 'published-at', 'source-url', 'retrieved-at'];
  for (const key of required) {
    if (!args[key]) throw new Error(`Missing required argument --${key}`);
  }
  const filePath = resolve(args.file);
  const bytes = await readFile(filePath);
  return createArtifactManifest({
    bytes,
    fileName: filePath,
    tableId: args.table,
    tableVersion: args.version,
    technicalNote: args['technical-note'],
    technicalNoteVersion: args['technical-note-version'],
    publishedAt: args['published-at'],
    sourceUrl: args['source-url'],
    retrievedAt: args['retrieved-at'],
  });
}

async function main() {
  try {
    const args = parseArguments(process.argv.slice(2));
    const manifest = await buildManifestFromFile(args);
    process.stdout.write(`${JSON.stringify(manifest, null, 2)}\n`);
  } catch (error) {
    process.stderr.write(`normative-artifact-manifest: ${error.message}\n`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main();
}
