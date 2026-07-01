import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import { createApp } from './server.ts';
import { stubBackend } from './agent/backends/stub.ts';
import { createFileTicketProvider } from './ticket/file.ts';
import type { RepoConfig } from './config.ts';

const repo: RepoConfig = { name: 'orders-api', path: 'sample-repo', kind: 'be', deployedSha: 't' };

let server: Server;
let base: string;
let ticketDir: string;

beforeAll(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'slt-srv-'));
  ticketDir = dir;
  const app = createApp({
    repo,
    backend: stubBackend,
    ticketProvider: createFileTicketProvider(dir),
  });
  server = app.listen(0);
  await once(server, 'listening');
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  base = `http://127.0.0.1:${String(port)}`;
});

afterAll(() => {
  server.close();
});

describe('GET /api/orders (demo bug)', () => {
  it('returns 200 for a valid status', async () => {
    const res = await fetch(`${base}/api/orders?status=paid`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { count: number };
    expect(body.count).toBeGreaterThan(0);
  });

  it('returns 500 with an x-request-id header for the buggy empty status', async () => {
    const res = await fetch(`${base}/api/orders?status=`);
    expect(res.status).toBe(500);
    expect(res.headers.get('x-request-id')).toBeTruthy();
    const body = (await res.json()) as { requestId?: string };
    expect(body.requestId).toBeTruthy();
  });
});

describe('POST /api/report (human-confirm gate + dedupe)', () => {
  const payload = {
    title: '[주문] /api/orders 500',
    severity: 'P2',
    errorSignature: "TypeError reading 'id'",
    context: { route: '/admin/orders', consoleErrors: [], failedRequests: [] },
    candidate: { file: 'order_service.js', line: 14 },
  };

  it('rejects a report without human confirmation', async () => {
    const res = await fetch(`${base}/api/report`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...payload, confirmedByUser: false }),
    });
    expect(res.status).toBe(400);
  });

  it('creates then dedupes an identical report', async () => {
    const send = () =>
      fetch(`${base}/api/report`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...payload, confirmedByUser: true }),
      }).then((r) => r.json() as Promise<{ id: string; deduped: boolean }>);
    const a = await send();
    const b = await send();
    expect(a.deduped).toBe(false);
    expect(b.deduped).toBe(true);
    expect(b.id).toBe(a.id);
  });

  it('drops a client-supplied candidate that does not exist in the repo', async () => {
    const res = await fetch(`${base}/api/report`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        errorSignature: 'ghost-case',
        candidate: { file: 'ghost.js', line: 999 }, // 존재하지 않는 file:line
        confirmedByUser: true,
      }),
    });
    const r = (await res.json()) as { id: string };
    const md = fs.readFileSync(path.join(ticketDir, `${r.id}.md`), 'utf8');
    expect(md).not.toContain('ghost.js'); // 검증 실패 후보는 티켓에 실리지 않음
  });
});

describe('POST /api/chat (SSE diagnosis)', () => {
  it('streams a diagnosis referencing the real repo', async () => {
    const res = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        message: '주문 목록이 안 보여요',
        mode: 'easy',
        context: {
          route: '/admin/orders',
          consoleErrors: ["TypeError: Cannot read properties of undefined (reading 'id')"],
          failedRequests: [
            { method: 'GET', url: '/api/orders?status=', status: 500, requestId: 'r1' },
          ],
        },
      }),
    });
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain('"type":"diagnosis"');
    expect(text).toContain('order_service.js');
  });
});
