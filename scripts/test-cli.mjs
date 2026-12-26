#!/usr/bin/env node
// Checks the text the CLI writes with --transcript, with and without speaker labels, for a
// transcription and for a watched video. The CLI runs against a server on this machine that answers
// sample results: nothing is sent to VidNavigator and no API key is read. No dependencies.
//
//   node scripts/test-cli.mjs           (also run by scripts/check.mjs)

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cli = join(root, 'skills', 'watch', 'scripts', 'vn.mjs');

const video_info = { title: 'Sample interview', channel: 'example_user', duration: 75 };
const labelled = [
  { start: 0, end: 4, text: 'Welcome to the show.', speaker: 'A' },
  { start: 4, end: 9, text: 'Today we talk about sleep.', speaker: 'A' },
  { start: 9, end: 14, text: 'Thank you for having me.', speaker: 'B' },
  { start: 41, end: 46, text: 'Eight hours is an average.', speaker: 'B' },
  { start: 70, end: 75, text: 'Good to know.', speaker: 'A' },
];
const plain = labelled.map(({ speaker, ...segment }) => segment);
const scenes = [
  { start: 0, end: 41, description: 'Two people sit at a table.', on_screen_text: 'SLEEP' },
  { start: 41, end: 75, description: 'A chart fills the picture.', on_screen_text: '' },
];
const speakers_error = {
  error: 'speakers_not_available',
  message: 'The speakers of this video could not be told apart. The transcript is returned without speaker labels.',
};

const HEADER = 'Title: Sample interview\nChannel: example_user\nDuration: 1:15\n\n';
const PLAIN_TEXT = `${HEADER}[0:00] Welcome to the show. Today we talk about sleep. Thank you for having me.
[0:41] Eight hours is an average. Good to know.
`;
const LABELLED_TEXT = `${HEADER}[0:00] A: Welcome to the show. Today we talk about sleep.
[0:09] B: Thank you for having me.
[0:41] B: Eight hours is an average.
[1:10] A: Good to know.
`;

const PLAIN_TIMELINE = `${HEADER}[0:00] (picture) Two people sit at a table. On screen: "SLEEP"
[0:00] Welcome to the show. Today we talk about sleep. Thank you for having me.
[0:41] (picture) A chart fills the picture.
[0:41] Eight hours is an average. Good to know.
`;
const LABELLED_TIMELINE = `${HEADER}[0:00] (picture) Two people sit at a table. On screen: "SLEEP"
[0:00] A: Welcome to the show. Today we talk about sleep.
[0:09] B: Thank you for having me.
[0:41] (picture) A chart fills the picture.
[0:41] B: Eight hours is an average.
[1:10] A: Good to know.
`;

const cases = [
  { tool: 'transcribe_video', name: 'without speakers', args: [], sent: undefined, result: { video_info, transcript: plain }, text: PLAIN_TEXT },
  { tool: 'transcribe_video', name: 'with speakers', args: ['include_speakers=true'], sent: true, result: { video_info, transcript: labelled }, text: LABELLED_TEXT },
  { tool: 'transcribe_video', name: 'speakers not told apart', args: ['include_speakers=true'], sent: true, result: { video_info, transcript: plain, speakers_error }, text: PLAIN_TEXT, says: speakers_error.message },
  { tool: 'watch_video', name: 'without speakers', args: [], sent: undefined, result: { video_info, transcript: plain, scenes }, text: PLAIN_TIMELINE },
  { tool: 'watch_video', name: 'with speakers', args: ['include_speakers=true'], sent: true, result: { video_info, transcript: labelled, scenes }, text: LABELLED_TIMELINE },
  { tool: 'watch_video', name: 'speakers not told apart', args: ['include_speakers=true'], sent: true, result: { video_info, transcript: plain, scenes, speakers_error }, text: PLAIN_TIMELINE, says: speakers_error.message },
];

const inputSchema = { type: 'object', properties: { video_url: { type: 'string' }, include_speakers: { type: 'boolean' } }, required: ['video_url'] };
const taskTypes = { transcribe_video: 'transcribe', watch_video: 'watch' };
const tools = Object.keys(taskTypes).map((name) => ({ name, inputSchema }));

let current = null;
let received = null;
const server = createServer(async (request, response) => {
  let body = '';
  for await (const chunk of request) body += chunk;
  const { id, method, params } = JSON.parse(body);
  let result = { tools };
  if (method === 'tools/call') {
    let answer = { status: 'success', data: { task_status: 'completed', ...current.result } };
    if (params.name in taskTypes) {
      received = { tool: params.name, ...params.arguments };
      answer = { status: 'accepted', task_id: 'task_1', task_type: taskTypes[params.name] };
    }
    result = { content: [{ type: 'text', text: JSON.stringify(answer) }] };
  }
  response.setHeader('Content-Type', 'application/json');
  response.end(JSON.stringify({ jsonrpc: '2.0', id, result }));
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));

const dir = mkdtempSync(join(tmpdir(), 'vn-cli-'));
const env = { ...process.env, VIDNAVIGATOR_MCP_URL: `http://127.0.0.1:${server.address().port}/mcp/`, VIDNAVIGATOR_API_KEY: 'test' };
let failed = 0;
for (current of cases) {
  const file = join(dir, 'transcript.txt');
  try {
    const args = [cli, current.tool, 'video_url=https://example.com/video/1', ...current.args, '--transcript', file];
    const { stdout } = await promisify(execFile)(process.execPath, args, { env });
    assert.equal(received.tool, current.tool);
    assert.equal(received.include_speakers, current.sent);
    assert.equal(readFileSync(file, 'utf8'), current.text);
    assert.equal(stdout.includes(speakers_error.message), Boolean(current.says));
  } catch (error) {
    failed++;
    console.error(`✗ ${current.tool} --transcript, ${current.name}: ${error.message}`);
  }
}
server.close();
rmSync(dir, { recursive: true, force: true });

if (failed) process.exit(1);
console.log(`✓ ${cases.length} --transcript outputs are as expected.`);
