#!/usr/bin/env node
// Checks the text the CLI writes with --transcript, with and without speaker labels, for a
// transcription and for a watched video, then the commands that watch a live. The CLI runs against a
// server on this machine that answers sample results, for the MCP server and for the REST API:
// nothing is sent to VidNavigator and no API key is read. No dependencies.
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
let tools = Object.keys(taskTypes).map((name) => ({ name, inputSchema }));

let current = null;
let received = null;
let apiAnswers = []; // what the REST API answers next: [HTTP status, body, headers]
let apiRequests = [];
const server = createServer(async (request, response) => {
  let body = '';
  for await (const chunk of request) body += chunk;
  if (request.url !== '/mcp/') {
    apiRequests.push({ call: `${request.method} ${request.url}`, key: request.headers['x-api-key'], body: body && JSON.parse(body) });
    const [status, answer, headers = {}] = apiAnswers.shift() ?? [500, 'no answer left in this test'];
    response.writeHead(status, headers);
    return response.end(typeof answer === 'string' ? answer : JSON.stringify(answer));
  }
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

// ---------------------------------------------------------------------------
// Watching a live: REST calls, with the MCP server listing tools of the same names or not
// ---------------------------------------------------------------------------

const session = { id: '0b9e3a52-6c1f-4d0e-9a77-1f2e3d4c5b6a', platform: 'tiktok', status: 'watching', end_reason: null };
const ended = { ...session, status: 'ended', end_reason: 'live_ended' };
const liveScenes = [
  { seq: 5, start: 0, end: 10, description: 'A hand holds a red mug.', on_screen_text: '-20%', timestamp: '2026-12-28T10:00:10Z' },
  { seq: 6, start: 10, end: 20, description: 'The mug is on a table.', on_screen_text: '', timestamp: '2026-12-28T10:00:20Z' },
];
const read = (state, found, after, more = false) => [
  200,
  { status: 'success', data: { session: state, scenes: found, pagination: { after_seq: after, next_after_seq: found.at(-1)?.seq ?? after, has_more: more } } },
];
const refusal = (status, error, message, extra) => [status, { status: 'error', error, error_code: error, message, ...extra }];
const started = [201, { status: 'success', data: { session, events_url: '/v1/x', check_status_url: '/v1/y' } }];

const TIKTOK = '/v1/tiktok/live/watch';
const YOUTUBE = '/v1/youtube/live/watch';
const sessionId = `session_id=${session.id}`;
const noHome = { HOME: dir, USERPROFILE: dir }; // no key file there

// `calls`: the requests the REST API must receive. `prints`: the JSON on the standard output.
const liveCases = [
  {
    name: 'start, by @username',
    args: ['start_tiktok_live_watch', 'username=@creator', 'max_duration_minutes=3'],
    answers: [started],
    calls: [`POST ${TIKTOK}`],
    body: { username: '@creator', max_duration_minutes: 3 },
    prints: (out) => assert.deepEqual([out.status, out.session, out.next_step.includes(session.id)], ['success', session, true]),
  },
  {
    name: 'start, 10 minutes by default',
    args: ['start_youtube_live_watch', 'channel=@newschannel'],
    answers: [started],
    calls: [`POST ${YOUTUBE}`],
    body: { channel: '@newschannel', max_duration_minutes: 10 },
  },
  {
    name: 'read, waits for a scene',
    args: ['get_tiktok_live_watch', sessionId, 'after_seq=4'],
    answers: [read({ ...session, status: 'starting' }, [], 4), read(session, liveScenes, 4)],
    calls: Array(2).fill(`GET ${TIKTOK}/${session.id}?after_seq=4&limit=200`),
    prints: ({ data }) => {
      assert.deepEqual(data.scenes, liveScenes);
      assert.match(data.next_step, /after_seq=6 /);
    },
  },
  {
    name: 'read, wait_seconds=0 answers at once',
    args: ['get_youtube_live_watch', sessionId, 'wait_seconds=0', 'limit=50'],
    answers: [read(session, [], 0)],
    calls: [`GET ${YOUTUBE}/${session.id}?after_seq=0&limit=50`],
    prints: ({ data }) => assert.match(data.next_step, /after_seq=0 /),
  },
  {
    name: 'read, session over with scenes left to read',
    args: ['get_tiktok_live_watch', sessionId, 'limit=2'],
    answers: [read(ended, liveScenes, 4, true)],
    calls: [`GET ${TIKTOK}/${session.id}?after_seq=0&limit=2`],
    prints: ({ data }) => assert.match(data.next_step, /after_seq=6 /),
  },
  {
    name: 'read, session over',
    args: ['get_tiktok_live_watch', sessionId, 'after_seq=6'],
    answers: [read(ended, [], 6)],
    calls: [`GET ${TIKTOK}/${session.id}?after_seq=6&limit=200`],
    prints: ({ data }) => assert.match(data.next_step, /over/),
  },
  {
    name: 'read, --transcript',
    args: ['get_tiktok_live_watch', sessionId, '--transcript', join(dir, 'live.txt')],
    answers: [read(session, liveScenes, 0)],
    calls: [`GET ${TIKTOK}/${session.id}?after_seq=0&limit=200`],
    says: /^2 scenes written to /,
    file: '[0:00] (picture) A hand holds a red mug. On screen: "-20%"\n[0:10] (picture) The mug is on a table.\n',
  },
  {
    name: 'stop',
    args: ['stop_youtube_live_watch', sessionId],
    answers: [[200, { status: 'success', data: { session: { ...session, stop_requested: true } } }]],
    calls: [`DELETE ${YOUTUBE}/${session.id}`],
    prints: ({ data }) => assert.equal(data.session.stop_requested, true),
  },
  {
    name: 'list',
    args: ['list_tiktok_live_watches', 'status=all'],
    answers: [[200, { status: 'success', data: { sessions: [ended] } }]],
    calls: [`GET ${TIKTOK}?status=all`],
    prints: ({ data }) => assert.deepEqual(data.sessions, [ended]),
  },
  {
    name: 'API error',
    args: ['start_tiktok_live_watch', 'username=creator'],
    answers: [refusal(503, 'system_overload', 'At full capacity.', { retry_after_seconds: 60 })],
    calls: [`POST ${TIKTOK}`],
    exit: 1,
    prints: (out) =>
      assert.deepEqual(out, {
        status: 'error', error: 'system_overload', message: 'At full capacity.', status_code: 503, retry_after_seconds: 60, tool: 'start_tiktok_live_watch',
      }),
  },
  {
    name: 'API error while reading',
    args: ['get_tiktok_live_watch', sessionId],
    answers: [refusal(404, 'session_not_found', 'No session.')],
    calls: [`GET ${TIKTOK}/${session.id}?after_seq=0&limit=200`],
    exit: 1,
    prints: (out) => assert.equal(out.error, 'session_not_found'),
  },
  {
    name: 'not enough credits',
    args: ['start_tiktok_live_watch', 'username=creator'],
    answers: [refusal(402, 'insufficient_credits', 'Insufficient credits.')],
    calls: [`POST ${TIKTOK}`],
    exit: 1,
    warns: /vidnavigator\.com\/pricing/,
  },
  {
    name: 'key refused',
    args: ['list_youtube_live_watches'],
    answers: [refusal(401, 'api_key_deactivated', 'This API key has been deactivated')],
    calls: [`GET ${YOUTUBE}?status=active`],
    exit: 3,
    warns: /refused: This API key has been deactivated/,
  },
  {
    name: 'an answer that is not JSON',
    args: ['list_youtube_live_watches'],
    answers: [[502, '<html>Bad gateway</html>']],
    calls: [`GET ${YOUTUBE}?status=active`],
    exit: 1,
    warns: /HTTP 502 with a body that is not JSON/,
  },
  {
    name: 'a redirect is not followed',
    args: ['list_youtube_live_watches'],
    answers: [[307, '', { Location: '/elsewhere' }]],
    calls: [`GET ${YOUTUBE}?status=active`],
    exit: 1,
    warns: /Cannot reach VidNavigator/,
  },
  { name: 'missing key', args: ['start_tiktok_live_watch', 'username=creator'], env: { ...noHome, VIDNAVIGATOR_API_KEY: '' }, exit: 3, warns: /No VidNavigator API key found/ },
  { name: 'another host', args: ['list_tiktok_live_watches'], env: { VIDNAVIGATOR_MCP_URL: 'https://example.com/mcp/' }, exit: 2, warns: /not a VidNavigator address/ },
  { name: 'missing session_id', args: ['stop_tiktok_live_watch'], exit: 2, warns: /needs 'session_id'/ },
  { name: 'session_id that is a path', args: ['stop_tiktok_live_watch', 'session_id=../room'], exit: 2, warns: /'session_id' must be the id/ },
  { name: 'wait_seconds too long', args: ['get_tiktok_live_watch', sessionId, 'wait_seconds=60'], exit: 2, warns: /'wait_seconds' must be from 0 to 50/ },
  { name: 'help', args: ['help', 'get_youtube_live_watch'], says: /session_id \(string, required\)[^]*after_seq[^]*wait_seconds[^]*limit/ },
  {
    name: 'each command listed once',
    args: ['tools'],
    says: (out) => {
      for (const platform of ['tiktok', 'youtube']) {
        for (const name of [`start_${platform}_live_watch`, `get_${platform}_live_watch`, `stop_${platform}_live_watch`, `list_${platform}_live_watches`]) {
          assert.equal(out.split('\n').filter((line) => line.startsWith(`  ${name} `)).length, 1, name);
        }
      }
    },
  },
];

const withoutLiveWatch = tools;
const withLiveWatch = [...tools, ...['start_tiktok_live_watch', 'get_tiktok_live_watch', 'list_youtube_live_watches'].map((name) => ({ name, inputSchema }))];
for (const [state, listed] of [['not listed by the MCP server', withoutLiveWatch], ['listed by the MCP server', withLiveWatch]]) {
  tools = listed;
  for (const test of liveCases) {
    apiAnswers = [...(test.answers ?? [])];
    apiRequests = [];
    try {
      const { code, stdout, stderr } = await promisify(execFile)(process.execPath, [cli, ...test.args], { env: { ...env, ...test.env } })
        .then((out) => ({ code: 0, ...out }), (error) => error);
      assert.equal(code, test.exit ?? 0, stderr);
      assert.deepEqual(apiRequests.map((request) => request.call), test.calls ?? []);
      for (const { key } of apiRequests) assert.equal(key, 'test');
      if (test.body) assert.deepEqual(apiRequests[0].body, test.body);
      test.prints?.(JSON.parse(stdout));
      if (typeof test.says === 'function') test.says(stdout);
      else if (test.says) assert.match(stdout, test.says);
      if (test.warns) assert.match(stderr, test.warns);
      if (test.file) assert.equal(readFileSync(join(dir, 'live.txt'), 'utf8'), test.file);
    } catch (error) {
      failed++;
      console.error(`✗ live watch (${state}), ${test.name}: ${error.message}`);
    }
  }
}
server.close();
rmSync(dir, { recursive: true, force: true });

if (failed) process.exit(1);
console.log(`✓ ${cases.length} --transcript outputs are as expected.`);
console.log(`✓ ${liveCases.length} live watch cases are as expected, with and without MCP tools of the same names.`);
