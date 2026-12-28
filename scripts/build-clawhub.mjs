#!/usr/bin/env node
// Builds the copies of the skills published on ClawHub (clawhub.ai, the registry of OpenClaw, also
// searched by Hermes Agent), and publishes them under the `vidnavigator` publisher.
//
// ClawHub differs from the Agent Skills format in three ways, handled here so that skills/ stays plain:
// - slugs are global and `watch` or `search` already belong to others: each skill is published as
//   vidnavigator-<name>, while its `name` (and so its slash command) does not change;
// - its security scan compares what a skill does with what it declares under `metadata.openclaw`
//   (environment variables, binaries), a nested block the Agent Skills format does not have;
// - every skill on ClawHub is released under MIT-0, so the `license: MIT` line is left out.
//
//   node scripts/build-clawhub.mjs             write dist/clawhub/<slug>/ and dist/openclaw-plugin/, print the plan
//   node scripts/build-clawhub.mjs --publish   then publish each skill (needs `clawhub login` or CLAWHUB_TOKEN)
//   node scripts/build-clawhub.mjs --dry-run   then ask ClawHub what it would publish, without uploading

import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'dist', 'clawhub');
const OWNER = 'vidnavigator';
const CLAWHUB = ['--yes', 'clawhub@0.27.0'];
const publish = process.argv.includes('--publish');
const dryRun = process.argv.includes('--dry-run');

// What ClawHub shows for each skill. Categories come from ClawHub's fixed list (docs/publishing.md),
// at most 3; topics are free labels, at most 5.
const LISTING = {
  watch: { title: 'VidNavigator Watch', categories: 'research,creative', topics: 'video,youtube,tiktok,instagram,transcription' },
  search: { title: 'VidNavigator Search', categories: 'research', topics: 'video-search,tiktok,youtube,social-media,transcription' },
  'tiktok-live': { title: 'VidNavigator TikTok LIVE', categories: 'research,communication', topics: 'tiktok,tiktok-live,live-streaming,transcription,social-listening' },
  'youtube-live': { title: 'VidNavigator YouTube Live', categories: 'research,communication', topics: 'youtube,youtube-live,live-streaming,transcription,social-listening' },
  'video-dataset': { title: 'VidNavigator Video Dataset', categories: 'research,automation', topics: 'video,data-extraction,tiktok,youtube,csv' },
  'vidnavigator-api': { title: 'VidNavigator API', categories: 'development,integrations', topics: 'video,transcription,api,sdk,youtube' },
};

// Declared to ClawHub's scan. The CLI bundled with five skills reads the key from VIDNAVIGATOR_API_KEY
// (or ~/.config/vidnavigator/api_key) and the endpoint from VIDNAVIGATOR_MCP_URL, and runs on Node.js.
const WITH_CLI = `  openclaw:
    primaryEnv: VIDNAVIGATOR_API_KEY
    requires:
      bins:
        - node
    envVars:
      - name: VIDNAVIGATOR_API_KEY
        required: true
        description: VidNavigator API key (starts with vna_), created at https://vidnavigator.com/studio/api. The bundled CLI also reads it from ~/.config/vidnavigator/api_key and sends it only to api.vidnavigator.com.
      - name: VIDNAVIGATOR_MCP_URL
        required: false
        description: Another VidNavigator MCP endpoint for the bundled CLI, https on a vidnavigator.com host or localhost for testing; any other address is refused. The CLI calls the REST API on the same host. Defaults to https://api.vidnavigator.com/mcp/.
    emoji: "🎬"
    homepage: https://github.com/vidnavigator/skills
`;
const WITHOUT_CLI = `  openclaw:
    envVars:
      - name: VIDNAVIGATOR_API_KEY
        required: false
        description: VidNavigator API key, read by the code this skill writes. This skill runs nothing itself.
    emoji: "🎬"
    homepage: https://github.com/vidnavigator/skills
`;

function fail(message) {
  console.error(`build-clawhub: ${message}`);
  process.exit(1);
}

// The frontmatter of these skills is flat `key: value` lines plus one `metadata:` block (scripts/check.mjs).
function clawhubSkillMd(text, withCli, where) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text);
  if (!match) fail(`${where}: no frontmatter`);
  const lines = match[1].split(/\r?\n/).filter((line) => !/^license:/.test(line));
  if (!lines.includes('metadata:')) fail(`${where}: no metadata block`);
  const version = /^\s+version:\s*"?([^"\s]+)"?/m.exec(match[1])?.[1];
  if (!version) fail(`${where}: no metadata.version`);
  const frontmatter = `${lines.join('\n')}\n${withCli ? WITH_CLI : WITHOUT_CLI}`;
  return { text: `---\n${frontmatter}---\n${text.slice(match[0].length)}`, version };
}

rmSync(outDir, { recursive: true, force: true });
const skills = readdirSync(join(root, 'skills'), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
const plan = [];
for (const name of skills) {
  const listing = LISTING[name];
  if (!listing) fail(`skills/${name} has no entry in LISTING: add its ClawHub title, categories and topics`);
  const slug = name.startsWith('vidnavigator-') ? name : `vidnavigator-${name}`;
  const source = join(root, 'skills', name);
  const target = join(outDir, slug);
  mkdirSync(dirname(target), { recursive: true });
  cpSync(source, target, { recursive: true });
  const withCli = existsSync(join(source, 'scripts', 'vn.mjs'));
  const { text, version } = clawhubSkillMd(readFileSync(join(source, 'SKILL.md'), 'utf8'), withCli, `skills/${name}/SKILL.md`);
  writeFileSync(join(target, 'SKILL.md'), text);
  plan.push({ name, slug, version, dir: target, ...listing });
}

// The same skills as one OpenClaw plugin, @vidnavigator/vidnavigator: a Codex-format bundle (ClawHub and
// OpenClaw read .codex-plugin/plugin.json) that also brings the hosted MCP server. OpenClaw keeps the
// `auth` and `oauth` fields of a Codex bundle's .mcp.json, so the server signs the user in with
// `openclaw mcp login vidnavigator`. A bundle cannot put an API key from the environment into an HTTP
// header in OpenClaw's own runtime; the skills' CLI still reads VIDNAVIGATOR_API_KEY.
const PLUGIN = `@${OWNER}/vidnavigator`;
const pluginDir = join(root, 'dist', 'openclaw-plugin');
rmSync(pluginDir, { recursive: true, force: true });
for (const p of plan) cpSync(p.dir, join(pluginDir, 'skills', p.name), { recursive: true });
mkdirSync(join(pluginDir, 'assets'), { recursive: true });
cpSync(join(root, '.claude-plugin', 'icon.png'), join(pluginDir, 'assets', 'icon.png'));
const manifest = JSON.parse(readFileSync(join(root, '.codex-plugin', 'plugin.json'), 'utf8'));
const pluginVersion = manifest.version;
manifest.mcpServers = './.mcp.json';
manifest.interface.longDescription = manifest.interface.longDescription.replace(
  'Needs a VidNavigator API key in VIDNAVIGATOR_API_KEY.',
  'Comes with the VidNavigator MCP server: sign in with `openclaw mcp login vidnavigator`. The skills also run with an API key in VIDNAVIGATOR_API_KEY: watching a live needs it when the MCP server lists no tool for it.',
);
mkdirSync(join(pluginDir, '.codex-plugin'), { recursive: true });
writeFileSync(join(pluginDir, '.codex-plugin', 'plugin.json'), `${JSON.stringify(manifest, null, 2)}\n`);
const mcpServer = { type: 'http', url: 'https://api.vidnavigator.com/mcp/', auth: 'oauth', oauth: { scope: 'mcp offline_access' } };
writeFileSync(join(pluginDir, '.mcp.json'), `${JSON.stringify({ mcpServers: { vidnavigator: mcpServer } }, null, 2)}\n`);
writeFileSync(
  join(pluginDir, 'README.md'),
  `# VidNavigator for OpenClaw

Online video for your agent: read what is said and shown in a YouTube, TikTok, Instagram, X, Facebook or Vimeo link, search TikTok, YouTube and Snapchat, see who is live on TikTok and YouTube, what they say and what they show, and turn many videos into a table.

\`\`\`bash
openclaw plugins install clawhub:${PLUGIN}
openclaw mcp login vidnavigator
\`\`\`

\`login\` prints a link: sign in to VidNavigator and click **Allow**. The plugin brings six skills (\`/watch\`, \`/search\`, \`/tiktok-live\`, \`/youtube-live\`, \`video-dataset\`, \`vidnavigator-api\`) and the hosted MCP server. The skills can also run with an API key in \`VIDNAVIGATOR_API_KEY\`, created at https://vidnavigator.com/studio/api (free trial): \`/tiktok-live\` and \`/youtube-live\` need it, and Node.js 18 or later, to watch what a live shows when the MCP server lists no tool for it.

Source and other agents: https://github.com/vidnavigator/skills. Docs: https://docs.vidnavigator.com/mcp-server#openclaw
`,
);

for (const p of plan) console.log(`${p.slug.padEnd(28)} ${p.version.padEnd(8)} ${p.title}`);
console.log(`${PLUGIN.padEnd(28)} ${pluginVersion.padEnd(8)} OpenClaw plugin (dist/openclaw-plugin)`);
if (!publish && !dryRun) process.exit(0);

// npx is a .cmd file on Windows, which only a shell can start; the shell then needs values with spaces quoted.
const onWindows = process.platform === 'win32';
const quoted = (value) => (onWindows ? `"${value}"` : value);
function clawhub(args, { quiet = false } = {}) {
  return spawnSync('npx', [...CLAWHUB, ...args], { encoding: 'utf8', shell: onWindows, stdio: quiet ? 'pipe' : 'inherit' });
}

if (process.env.CLAWHUB_TOKEN) {
  const login = clawhub(['login', '--token', process.env.CLAWHUB_TOKEN, '--no-input'], { quiet: true });
  if (login.status !== 0) fail(`login with CLAWHUB_TOKEN failed: ${login.stderr || login.stdout}`);
}

let failed = 0;
for (const p of plan) {
  // Keep ClawHub's version equal to metadata.version: pass it when ClawHub does not have it yet. When it
  // does, publish without it, so unchanged content is skipped (a change without a version bump becomes a
  // ClawHub patch version).
  const inspect = clawhub(['inspect', `@${OWNER}/${p.slug}`, '--versions', '--json'], { quiet: true });
  const known = inspect.status === 0 && inspect.stdout.includes(`"${p.version}"`);
  const isNew = inspect.status !== 0;
  const args = ['skill', 'publish', quoted(p.dir), '--slug', p.slug, '--name', quoted(p.title), '--owner', OWNER];
  if (!known) args.push('--version', p.version, '--changelog', quoted(`Version ${p.version} from github.com/vidnavigator/skills`));
  if (isNew) args.push('--categories', p.categories, '--topics', p.topics);
  if (dryRun) args.push('--dry-run');
  console.log(`\n${p.slug}: ${isNew ? 'new' : known ? `${p.version} already there, publish only if changed` : `publish ${p.version}`}`);
  if (clawhub(args).status !== 0) failed++;
}

// The plugin takes an explicit version; ClawHub refuses one it already has, so publish only a new one.
const inspectPlugin = clawhub(['package', 'inspect', PLUGIN, '--json'], { quiet: true });
if (inspectPlugin.status === 0 && inspectPlugin.stdout.includes(`"${pluginVersion}"`)) {
  console.log(`\n${PLUGIN}: ${pluginVersion} already published`);
} else {
  const commit = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout.trim();
  const args = ['package', 'publish', quoted(pluginDir), '--family', 'bundle-plugin', '--name', PLUGIN, '--display-name', 'VidNavigator'];
  args.push('--owner', OWNER, '--version', pluginVersion, '--changelog', quoted(`Version ${pluginVersion} from github.com/vidnavigator/skills`));
  args.push('--topics', 'video,youtube,tiktok,transcription,mcp', '--source-repo', 'vidnavigator/skills', '--source-path', '.');
  if (commit) args.push('--source-commit', commit);
  if (dryRun) args.push('--dry-run');
  console.log(`\n${PLUGIN}: publish ${pluginVersion}`);
  if (clawhub(args).status !== 0) failed++;
}
if (failed) fail(`${failed} package(s) not published`);
