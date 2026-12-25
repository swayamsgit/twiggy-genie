// Stream behaviour: the format a browser EventSource needs, resumption after a
// dropped connection, and a clean failure when the client goes away mid-stream.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { MemoryKV } from '../src/store.js';

const env = { TWIGGY_KV: new MemoryKV(), TOKEN_SECRET: 'sse-secret' };
let ipSeq = 0;
const call = (path, opts = {}, token) =>
  worker.fetch(
    new Request(`http://local${path}`, {
      ...opts,
      headers: {
        'content-type': 'application/json',
        'cf-connecting-ip': `10.2.${Math.floor(ipSeq / 250)}.${++ipSeq % 250}`,
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(opts.headers || {}),
      },
    }),
    env,
    { waitUntil() {} },
  );

async function orderReady() {
  const token = (await (await call('/api/token', { method: 'POST', body: JSON.stringify({ name: 'Asha', city: 'Bengaluru', diet: 'veg', budget: 600 }) })).json()).token;
  const rid = (await (await call('/api/restaurants?limit=1', {}, token)).json()).results[0].id;
  const menu = await (await call(`/api/restaurants/${rid}/menu`, {}, token)).json();
  const dish = menu.dishes.find((d) => d.allowed !== false) || menu.dishes[0];
  await call('/api/cart', { method: 'POST', body: JSON.stringify({ dish_id: dish.id, qty: 1 }) }, token);
  const preview = await (await call('/api/orders/preview', { method: 'POST' }, token)).json();
  const placed = await (await call('/api/orders', { method: 'POST', body: JSON.stringify({ confirmation_id: preview.confirmation_id }) }, token)).json();
  return { token, orderId: placed.order.id };
}

// Read frames until `predicate` says stop, or the timeout fires.
async function readFrames(res, count, ms = 1500) {
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const frames = [];
  const deadline = Date.now() + ms;
  while (frames.length < count && Date.now() < deadline) {
    const chunk = await Promise.race([reader.read(), new Promise((r) => setTimeout(() => r({ timeout: true }), Math.max(1, deadline - Date.now())))]);
    if (chunk.timeout || chunk.done) break;
    buffer += decoder.decode(chunk.value, { stream: true });
    let split;
    while ((split = buffer.indexOf('\n\n')) !== -1) {
      frames.push(buffer.slice(0, split));
      buffer = buffer.slice(split + 2);
    }
  }
  return { frames, reader };
}

test('sse: order stream opens with a retry hint and numbered frames', async () => {
  const { token, orderId } = await orderReady();
  const res = await call(`/api/orders/${orderId}/stream`, { headers: { accept: 'text/event-stream' } }, token);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/event-stream/);
  const { frames, reader } = await readFrames(res, 3);
  await reader.cancel().catch(() => {});
  assert.ok(frames[0].startsWith('retry: '), `first chunk was ${JSON.stringify(frames[0])}`);
  const dataFrame = frames.find((f) => f.includes('data: '));
  assert.ok(dataFrame, 'no data frame arrived');
  assert.match(dataFrame, /^id: \d+/m, 'frames must carry an id so EventSource can resume');
  const payload = JSON.parse(dataFrame.slice(dataFrame.indexOf('data: ') + 6));
  assert.equal(payload.type, 'status');
  assert.ok(payload.status);
});

test('sse: a reconnect resumes without replaying what the client already saw', async () => {
  const { token, orderId } = await orderReady();
  const first = await call(`/api/orders/${orderId}/stream`, {}, token);
  const { frames, reader } = await readFrames(first, 2);
  await reader.cancel().catch(() => {});
  const seen = Number((frames.find((f) => f.includes('data: ')) || '').match(/id: (\d+)/)?.[1] || 0);
  assert.ok(seen > 0, 'first connection produced no numbered frame');

  const resumed = await call(`/api/orders/${orderId}/stream`, { headers: { 'last-event-id': String(seen) } }, token);
  const second = await readFrames(resumed, 2);
  await second.reader.cancel().catch(() => {});
  const nextIds = second.frames.filter((f) => f.includes('data: ')).map((f) => Number(f.match(/id: (\d+)/)?.[1] || 0));
  assert.ok(nextIds.every((id) => id > seen), `resumed stream replayed ids ${JSON.stringify(nextIds)} after ${seen}`);
});

test('sse: a client that drops mid-stream does not break the worker', async () => {
  const { token, orderId } = await orderReady();
  const res = await call(`/api/orders/${orderId}/stream`, {}, token);
  const { reader } = await readFrames(res, 1);
  await reader.cancel().catch(() => {});
  // The worker is still healthy for everyone else.
  const health = await call('/api/health');
  assert.equal(health.status, 200);
  const again = await call(`/api/orders/${orderId}`, {}, token);
  assert.equal(again.status, 200);
});

test('sse: the chat stream also opens with a retry hint', async () => {
  const token = (await (await call('/api/token', { method: 'POST', body: JSON.stringify({ name: 'Asha', city: 'Bengaluru', diet: 'veg' }) })).json()).token;
  const res = await call('/api/chat', { method: 'POST', body: JSON.stringify({ message: 'veg dinner under 400' }) }, token);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/event-stream/);
  const { frames, reader } = await readFrames(res, 2, 2500);
  await reader.cancel().catch(() => {});
  assert.ok(frames[0].startsWith('retry: '));
});
