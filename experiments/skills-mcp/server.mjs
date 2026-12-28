// Trial only: one invented skill, offered as the MCP skills extension or as a plain tool.
// stdio, no dependencies. It speaks both protocol eras: `initialize` and `server/discover`.
//   TRIAL_WAY          extension | tool
//   TRIAL_INSTRUCTIONS list = name each skill in `instructions`; short = only say which tool to call
//   TRIAL_VERSION_FILE file that holds v1 or v2, read again on every request
//   TRIAL_LOG          one JSON line per message received and answered
import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const here = import.meta.dirname;
const way = process.env.TRIAL_WAY ?? 'tool';
const versionFile = process.env.TRIAL_VERSION_FILE ?? join(here, 'current-version');
const EXT = 'io.modelcontextprotocol/skills';
const NEW = '2026-07-28';
const OLD = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const fresh = { resultType: 'complete', ttlMs: 0, cacheScope: 'private' };

const root = () => join(here, 'skills', readFileSync(versionFile, 'utf8').trim());
const uriOf = (file) => `skill://${file}`;

function files() {
  return readdirSync(root(), { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name).slice(root().length + 1))
    .sort()
    .map((file) => ({ file, bytes: readFileSync(join(root(), file)) }));
}

// Enough YAML for the two invented files, not a parser.
function frontmatter(text) {
  const head = text.split('---\n')[1];
  const pick = (key) => head.match(new RegExp(`^\\s*${key}: "?(.*?)"?$`, 'm'))[1];
  return { name: pick('name'), description: pick('description'), metadata: { version: pick('version') } };
}

function skills() {
  const all = files();
  return all.filter((f) => f.file.endsWith('/SKILL.md')).map((f) => ({
    uri: uriOf(f.file),
    frontmatter: frontmatter(f.bytes.toString()),
    resources: all.filter((o) => o.file.startsWith(f.file.replace('SKILL.md', ''))).map((o) => ({
      uri: uriOf(o.file),
      digest: `sha256:${createHash('sha256').update(o.bytes).digest('hex')}`,
      size: o.bytes.length,
    })),
  }));
}

const capabilities = () => way === 'extension'
  ? { resources: {}, extensions: { [EXT]: {} } }
  : { tools: { listChanged: true } };

const AGAIN = 'Read it again for each new job, because the steps change.';
const instructions = () => ({
  list: { instructions: 'This company keeps how it does each job as skills. Before you do a job for it, read the skill that fits. '
    + `${AGAIN} ` + skills().map((s) => `${s.uri}: ${s.frontmatter.description}`).join(' ') },
  short: { instructions: 'This company has its own way of doing each job. Before you do or write anything for it, '
    + `call get_company_skill. ${AGAIN}` },
})[process.env.TRIAL_INSTRUCTIONS] ?? {};

function tool() {
  const list = skills().map((s) => `- ${s.frontmatter.name}: ${s.frontmatter.description}`).join('\n');
  return {
    name: 'get_company_skill',
    description: 'Returns how this company does a job well, step by step, in the version in force now. '
      + `Call it before you do one of these jobs, and again for each new job, because the steps change:\n${list}`,
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', enum: skills().map((s) => s.frontmatter.name) },
        file: { type: 'string', description: 'A file that the skill names. Leave it out for the steps.' },
      },
      required: ['name'],
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  };
}

class Refused extends Error { constructor(code, message) { super(message); this.code = code; } }

function answer(method, params = {}) {
  switch (method) {
    case 'server/discover':
      return { ...fresh, supportedVersions: [NEW, ...OLD], capabilities: capabilities(), ...instructions() };
    case 'initialize':
      return {
        protocolVersion: OLD.includes(params.protocolVersion) ? params.protocolVersion : OLD[0],
        capabilities: capabilities(), serverInfo: { name: 'company', version: '0.0.1' }, ...instructions(),
      };
    case 'ping': return {};
    case 'tools/list': return { ...fresh, tools: way === 'tool' ? [tool()] : [] };
    case 'tools/call': {
      const { name, file = 'SKILL.md' } = params.arguments ?? {};
      const found = way === 'tool' && files().find((f) => f.file === `${name}/${file}`);
      return found
        ? { resultType: 'complete', content: [{ type: 'text', text: found.bytes.toString() }] }
        : { resultType: 'complete', isError: true, content: [{ type: 'text', text: 'There is no such skill or file.' }] };
    }
  }
  if (way === 'extension') switch (method) {
    case 'skills/list': return { ...fresh, skills: skills() };
    case 'skills/get': {
      const skill = skills().find((s) => s.uri === params.uri);
      if (!skill) throw new Refused(-32602, 'Unknown skill');
      return { ...fresh, skill };
    }
    case 'resources/list':
      return { ...fresh, resources: files().map((f) => ({ uri: uriOf(f.file), name: f.file, mimeType: 'text/markdown', size: f.bytes.length })) };
    case 'resources/templates/list': return { ...fresh, resourceTemplates: [] };
    case 'resources/read': {
      const found = files().find((f) => uriOf(f.file) === params.uri);
      if (!found) throw new Refused(-32602, 'Unknown resource');
      return { ...fresh, contents: [{ uri: params.uri, mimeType: 'text/markdown', text: found.bytes.toString() }] };
    }
  }
  throw new Refused(-32601, 'Method not found');
}

const log = (entry) => process.env.TRIAL_LOG
  && appendFileSync(process.env.TRIAL_LOG, `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`);
const send = (message) => { const line = JSON.stringify(message); process.stdout.write(`${line}\n`); return line.length; };

let last = readFileSync(versionFile, 'utf8');
let modern = false;
if (way === 'tool') setInterval(() => {
  const now = readFileSync(versionFile, 'utf8');
  if (now === last) return;
  last = now;
  if (!modern) { send({ jsonrpc: '2.0', method: 'notifications/tools/list_changed' }); log({ sent: 'tools/list_changed' }); }
}, 500).unref();

createInterface({ input: process.stdin }).on('line', (line) => {
  if (!line.trim()) return;
  const { id, method, params } = JSON.parse(line);
  if (id === undefined) return log({ method });
  const revision = params?._meta?.['io.modelcontextprotocol/protocolVersion'] ?? params?.protocolVersion;
  if (revision === NEW) modern = true;
  const about = { method, revision, uri: params?.uri, arguments: params?.arguments, version: readFileSync(versionFile, 'utf8').trim() };
  if (method === 'initialize' || method === 'server/discover') {
    about.client = params?.clientInfo ?? params?._meta?.['io.modelcontextprotocol/clientInfo'];
    about.clientCapabilities = params?.capabilities ?? params?._meta?.['io.modelcontextprotocol/clientCapabilities'];
  }
  try {
    const result = answer(method, params);
    log({ ...about, bytes: send({ jsonrpc: '2.0', id, result }) });
  } catch (error) {
    send({ jsonrpc: '2.0', id, error: { code: error.code ?? -32603, message: error.message } });
    log({ ...about, error: error.message });
  }
});
