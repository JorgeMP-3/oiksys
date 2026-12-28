// Reads the skill with the official client, before and after the change of version.
// Run it in a container that has @modelcontextprotocol/client@2.4.0: node check-extension.mjs PATH_TO_server.mjs
import { writeFileSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { SkillsClient } from '@modelcontextprotocol/client/ext/skills';

const version = '/tmp/skill-version';
writeFileSync(version, 'v1');
const client = new Client({ name: 'check', version: '0.0.1' }, { versionNegotiation: { mode: 'auto' } });
await client.connect(new StdioClientTransport({
  command: process.execPath, args: [process.argv[2]],
  env: { ...process.env, TRIAL_WAY: 'extension', TRIAL_VERSION_FILE: version },
}));
const skills = new SkillsClient(client);
console.log('declared:', skills.supported);
const { skills: [first], invalid } = await skills.list();
console.log('listed:', first.uri, 'version', first.frontmatter.metadata.version, 'invalid:', invalid.length);
for (const { uri } of first.resources) console.log('read:', uri, 'digest verified:', (await skills.read(first, uri)).verified);

writeFileSync(version, 'v2');
await skills.read(first).then(() => console.log('OLD ENTRY ACCEPTED'), (e) => console.log('old entry after the change: refused,', e.reason));
const { skill } = await skills.get(first.uri);
console.log('asked again: version', skill.frontmatter.metadata.version, 'digest verified:', (await skills.read(skill)).verified);
await client.close();
