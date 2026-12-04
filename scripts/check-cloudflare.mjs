import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash, randomBytes} from 'node:crypto';
import {Miniflare} from 'miniflare';

// Test the Wrangler-built Worker in workerd with real SQLite Durable Objects.
// ALL outbound traffic is intercepted. Never contact a real pod or paid API.
const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8'));
assert.equal(config.main, 'cloudflare/worker.ts');
assert.equal(config.alias['@netlify/blobs'], './cloudflare/storage.ts');
assert.deepEqual(config.triggers.crons, ['* * * * *']);
const bundle = readFileSync('.cloudflare-build/worker.js', 'utf8');
assert.ok(!bundle.includes('api.netlify.com') && !bundle.includes('NETLIFY_BLOBS_CONTEXT'), 'Worker must not call Netlify storage');

const token = 'a'.repeat(64), otherToken = 'b'.repeat(64);
const key = 'rpa_' + 'fake-key-for-tests-'.repeat(3);
const calls = [];
let queue = {queue_running: [], queue_pending: []}, queueOffline = false, redirectReady = false, stopCalls = 0, promptCalls = 0;
let pod = {id: 'testpod', name: 'Test GPU', status: 'RUNNING', actions: ['stop', 'terminate'], gpu: {id: 'GPU'}, ports: ['8188/http'], env: {PRIVATE: 'redact-me'}};
const upstream = async request => {
  const url = new URL(request.url), path = url.pathname;
  calls.push({host: url.hostname, path, method: request.method});
  if (url.hostname === 'api.runpod.io') {
    assert.equal(request.headers.get('authorization'), 'Bearer ' + key);
    if (path === '/v2/pods') return Response.json({pods: [pod], pagination: {hasNextPage: false}});
    if (path === '/v2/pods/testpod') return Response.json(pod);
    if (path === '/v2/pods/testpod/action') {
      assert.deepEqual(await request.json(), {action: 'stop'});
      stopCalls++;
      pod = {...pod, status: 'EXITED', actions: ['start', 'terminate']};
      return Response.json(pod);
    }
  }
  if (url.hostname === 'testpod-8188.proxy.runpod.net') {
    if (path === '/system_stats') return redirectReady ? Response.redirect('https://unexpected.test/', 302) : Response.json({devices: [{name: 'Test GPU'}]});
    if (path.startsWith('/object_info/')) return Response.json({[decodeURIComponent(path.split('/').pop())]: {input: {required: {}}}});
    if (path === '/queue') return queueOffline ? Response.json({error: 'offline'}, {status: 503}) : Response.json(queue);
    if (path.startsWith('/history')) return Response.json({});
    if (path === '/view') {
      assert.equal(request.headers.get('range'), 'bytes=1-3');
      return new Response('lip', {status: 206, headers: {'Content-Type': 'video/mp4', 'Content-Range': 'bytes 1-3/4', 'Content-Length': '3', 'Accept-Ranges': 'bytes'}});
    }
    if (path === '/prompt') { promptCalls++; return Response.json({prompt_id: 'resumed-shot'}); }
  }
  if (url.hostname === 'api.openai.com' && path.startsWith('/v1/models/')) return Response.json({id: 'gpt-6-luna'});
  throw new Error('Unexpected outbound request blocked: ' + request.method + ' ' + url.origin + path);
};

const mf = new Miniflare({
  cf: false,
  workers: [{
  name: 'pocket-test', modules: true, scriptPath: '.cloudflare-build/worker.js',
  compatibilityDate: config.compatibility_date, compatibilityFlags: config.compatibility_flags,
  durableObjects: {POCKET_STORAGE: {className: 'PocketStorage', useSQLite: true}},
  assets: {
    workerName: 'pocket-test', routerConfig: {has_user_worker: true},
    directory: './dist', binding: 'ASSETS', run_worker_first: config.assets.run_worker_first,
    assetConfig: {not_found_handling: 'single-page-application'},
  },
  outboundService: upstream,
  }],
});

const hash = value => createHash('sha256').update(value).digest('hex');
const base = 'https://testpod-8188.proxy.runpod.net';
const api = (path, {method = 'GET', body, auth, headers = {}} = {}) => mf.dispatchFetch('https://studio.test' + path, {
  method, headers: {...(auth ? {Authorization: 'Bearer ' + auth} : {}), ...(body === undefined ? {} : {'Content-Type': 'application/json'}), ...headers},
  ...(body === undefined ? {} : {body: typeof body === 'string' ? body : JSON.stringify(body)}),
});
const control = (method = 'GET', body, auth = token) => api('/.netlify/functions/pod-control', {method, body, auth});
const sync = (method, body, headers = {}, auth = token) => api('/.netlify/functions/device-sync', {method, body, headers, auth});
const pair = (body, auth, ip = '198.51.100.10') => api('/.netlify/functions/device-pairing', {method: 'POST', body, auth, headers: {'CF-Connecting-IP': ip}});

try {
  const ns = await mf.getDurableObjectNamespace('POCKET_STORAGE');
  const store = async (name, payload) => {
    const stub = ns.get(ns.idFromName(name));
    const response = await stub.fetch('https://storage.internal', {method: 'POST', body: JSON.stringify(payload)});
    assert.equal(response.status, 200);
    return response.json();
  };
  const readWatch = () => store('pocket-pod-watch-v1', {op: 'get', key: hash(token) + '/testpod'});
  const seedWatch = data => store('pocket-pod-watch-v1', {op: 'set', key: hash(token) + '/testpod', value: JSON.stringify(data)});

  let response = await api('/');
  assert.equal(response.status, 200);
  assert.match(await response.text(), /<html/);
  for (const path of ['/api', '/api/missing', '/.netlify/functions', '/.netlify/functions/pod-watch', '/.netlify/functions/storage']) {
    response = await api(path);
    assert.equal(response.status, 404, path + ': ' + await response.clone().text());
    assert.match(response.headers.get('content-type'), /json/);
  }
  assert.equal((await api('/api/comfy')).status, 405);
  assert.equal((await control('GET', undefined, 'invalid')).status, 401);
  assert.equal((await api('/api/comfy', {method: 'POST', body: {base, action: 'ready'}, headers: {Origin: 'https://other.test'}})).status, 403);
  assert.equal(calls.length, 0, 'Static files, invalid routes and unauthenticated requests never call RunPod');

  response = await api('/api/comfy', {method: 'POST', body: {base, action: 'ready'}});
  assert.deepEqual(await response.json(), {ready: true});
  redirectReady = true;
  response = await api('/api/comfy', {method: 'POST', body: {base, action: 'ready'}});
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /redirected/);
  redirectReady = false;
  response = await api('/api/comfy', {method: 'POST', body: {base, action: 'connect', mode: 'r2v'}});
  assert.equal(response.status, 200, await response.clone().text());
  assert.equal((await response.json()).connected, true);
  response = await api('/api/media?' + new URLSearchParams({base, filename: 'clip.mp4', download: '1'}), {headers: {Range: 'bytes=1-3'}});
  assert.equal(response.status, 206);
  assert.equal(response.headers.get('content-range'), 'bytes 1-3/4');
  assert.match(response.headers.get('content-disposition'), /attachment/);
  assert.match(response.headers.get('cache-control'), /no-store/);
  assert.equal(await response.text(), 'lip');
  response = await api('/api/media?' + new URLSearchParams({base, filename: 'clip.mp4'}), {method: 'HEAD', headers: {Range: 'bytes=1-3'}});
  assert.equal(response.status, 206);
  assert.equal(await response.text(), '');
  assert.equal(promptCalls, 0);
  assert.equal(stopCalls, 0);
  console.log('Cloudflare runtime: static app, API routing, no-login access, ComfyUI readiness/connect, media streaming/ranges and cross-site checks passed.');

  // Exercise real SQLite revisions and maximum-sized sync records, not a Map.
  const encrypted = '1.' + 'x'.repeat(16) + '.' + 'y'.repeat(1_999_981);
  assert.equal(encrypted.length, 2_000_000);
  response = await sync('PUT', encrypted, {'X-Pocket-Sync-Create': '*'});
  assert.equal(response.status, 204, await response.clone().text());
  const etag = response.headers.get('x-pocket-sync-revision');
  assert.ok(etag);
  response = await sync('GET');
  assert.equal(await response.text(), encrypted);
  response = await sync('GET', undefined, {'X-Pocket-Sync-Known': etag});
  assert.equal(response.status, 304);
  assert.equal((await sync('GET', undefined, {}, otherToken)).status, 404);
  const small = '1.' + 'a'.repeat(16) + '.' + 'b'.repeat(22);
  const writes = await Promise.all([sync('PUT', small, {'X-Pocket-Sync-Match': etag}), sync('PUT', small, {'X-Pocket-Sync-Match': etag})]);
  assert.deepEqual(writes.map(r => r.status).sort(), [204, 412]);
  assert.equal((await sync('PUT', small, {'X-Pocket-Sync-Create': '*'})).status, 412);
  assert.equal((await sync('PUT', encrypted + 'x', {'X-Pocket-Sync-Match': etag})).status, 413);
  assert.equal((await sync('PUT', 'not-encrypted', {'X-Pocket-Sync-Match': etag})).status, 400);

  // Pagination and prefix isolation are required when removing credential access.
  const entries = Array.from({length: 205}, (_, i) => ({op: 'set', key: 'owner/' + String(i).padStart(3, '0'), value: '{}'}));
  for (let i = 0; i < entries.length; i += 20) await Promise.all(entries.slice(i, i + 20).map(p => store('pocket-resume-receipts-v1', p)));
  await store('pocket-resume-receipts-v1', {op: 'set', key: 'other/000', value: '{}'});
  const firstPage = await store('pocket-resume-receipts-v1', {op: 'list', prefix: 'owner/'});
  const lastPage = await store('pocket-resume-receipts-v1', {op: 'list', prefix: 'owner/', cursor: firstPage.cursor});
  assert.equal(firstPage.blobs.length, 200);
  assert.equal(lastPage.blobs.length, 5);
  assert.equal(lastPage.cursor, '');
  console.log('Cloudflare SQLite: 2 MB encrypted sync roundtrip, unchanged revision, concurrent CAS, account isolation and paginated prefix listing passed.');

  const secret = 'PS1-' + randomBytes(32).toString('base64url'), owner = hash('pocket-sync-room-v1:' + secret);
  response = await pair({action: 'create', secret, scope: 'runpod'}, owner);
  assert.equal(response.status, 200, await response.clone().text());
  const invite = await response.json();
  response = await pair({action: 'join', pin: invite.pin, device: 'Phone'}, undefined, '198.51.100.11');
  const joined = await response.json();
  assert.ok(joined.ticket);
  response = await pair({action: 'status', pin: invite.pin, ticket: joined.ticket});
  assert.deepEqual(await response.json(), {waiting: true});
  response = await pair({action: 'peek', pin: invite.pin}, owner);
  const pending = (await response.json()).pending;
  assert.equal((await pair({action: 'approve', pin: invite.pin, request: pending.request}, otherToken)).status, 401);
  assert.equal((await pair({action: 'approve', pin: invite.pin, request: pending.request}, owner)).status, 200);
  const claims = await Promise.all([pair({action: 'status', pin: invite.pin, ticket: joined.ticket}), pair({action: 'status', pin: invite.pin, ticket: joined.ticket})]);
  assert.equal(claims.filter(r => r.status === 200).length, 1);
  assert.equal((await claims.find(r => r.status === 200).json()).secret, secret);
  for (let n = 0; n < 5; n++) await pair({action: 'join', pin: '9999'}, undefined, '198.51.100.99');
  assert.equal((await pair({action: 'join', pin: '9999'}, undefined, '198.51.100.99')).status, 429);
  console.log('Cloudflare pairing: owner approval, authenticated disclosure, concurrent single-use claims and client-IP rate limit passed.');

  assert.equal((await control('GET')).status, 200);
  response = await control('PUT', {key});
  assert.equal(response.status, 200, await response.clone().text());
  assert.ok(!(await response.text()).includes('redact-me'));
  const credential = await store('pocket-pod-credentials-v1', {op: 'get', key: hash(token)});
  assert.ok(!credential.value.includes(key), 'RunPod key is encrypted at rest');
  assert.equal((await (await control('GET')).json()).configured, true);
  assert.equal((await (await control('GET', undefined, otherToken)).json()).configured, false);
  const fakeAIKey = 'sk-' + 'test-only-'.repeat(6);
  response = await api('/.netlify/functions/prompt-assistant', {method: 'PUT', auth: token, body: {key: fakeAIKey}});
  assert.equal(response.status, 200);
  const aiCredential = await store('pocket-ai-credentials-v1', {op: 'get', key: hash(token)});
  assert.ok(!aiCredential.value.includes(fakeAIKey));
  assert.equal((await api('/.netlify/functions/prompt-assistant', {method: 'DELETE', auth: token})).status, 200);
  assert.equal(stopCalls, 0);
  assert.equal(promptCalls, 0);

  const worker = await mf.getWorker();
  queue = {queue_running: [[1, 'clip-a']], queue_pending: []};
  assert.equal((await control('POST', {id: 'testpod', action: 'watch_arm'})).status, 200);
  queue = {queue_running: [], queue_pending: []};
  await worker.scheduled({cron: '* * * * *'});
  let watch = JSON.parse((await readWatch()).value);
  assert.equal(watch.state, 'idle');
  assert.equal(stopCalls, 0, 'First idle check cannot stop the pod');
  await worker.scheduled({cron: '* * * * *'});
  assert.equal(stopCalls, 0, 'Second check still needs at least 60 seconds');
  await seedWatch({...watch, idleAt: Date.now() - 61_000});
  await Promise.all([worker.scheduled({cron: '* * * * *'}), worker.scheduled({cron: '* * * * *'})]);
  assert.equal(stopCalls, 1, 'Concurrent schedulers claim exactly one stop');
  watch = JSON.parse((await readWatch()).value);
  assert.equal(watch.state, 'stopped');
  assert.equal(watch.access, '');

  pod = {...pod, status: 'RUNNING', actions: ['stop']};
  queue = {queue_running: [[1, 'clip-b']], queue_pending: []};
  await control('POST', {id: 'testpod', action: 'watch_arm'});
  queue = {queue_running: [], queue_pending: []};
  await worker.scheduled({cron: '* * * * *'});
  watch = JSON.parse((await readWatch()).value);
  await seedWatch({...watch, idleAt: Date.now() - 61_000});
  queueOffline = true;
  await worker.scheduled({cron: '* * * * *'});
  assert.equal(stopCalls, 1, 'Offline queue must not be assumed empty');
  queueOffline = false;
  await control('POST', {id: 'testpod', action: 'watch_off'});
  await worker.scheduled({cron: '* * * * *'});
  assert.equal(stopCalls, 1, 'Manual OFF survives cron');
  assert.equal((await control('DELETE')).status, 200);
  assert.equal((await store('pocket-pod-credentials-v1', {op: 'get', key: hash(token)})), null);
  console.log('Cloudflare credentials/cron: encrypted keys, account isolation, browser-independent checks, 60-second guard, concurrent lease, offline protection, manual OFF and credential removal passed.');

  // Resume receipts also use SQLite, so retries cannot submit duplicate work.
  const resumeBody = {base, id: 'paused-shot', graph: {'1': {class_type: 'CLIPTextEncode', inputs: {text: 'Test'}}}};
  response = await api('/.netlify/functions/resume-shot', {method: 'POST', body: resumeBody});
  assert.equal(response.status, 200, await response.clone().text());
  assert.equal((await response.json()).id, 'resumed-shot');
  response = await api('/.netlify/functions/resume-shot', {method: 'POST', body: resumeBody});
  assert.equal(response.status, 200);
  assert.equal(promptCalls, 1);
  assert.ok(calls.every(c => ['api.runpod.io', 'testpod-8188.proxy.runpod.net', 'api.openai.com'].includes(c.host)));
  console.log('Cloudflare resume receipt retry passed. All pod/AI traffic was mocked; no live paid actions occurred.');
} finally {
  await mf.dispose();
}
