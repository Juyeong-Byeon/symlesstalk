import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createFileTicketProvider } from './file.ts';
import type { TicketRequest } from '../types.ts';

function req(over: Partial<TicketRequest>): TicketRequest {
  return { title: 't', body: 'b', dedupeHash: 'h1', confirmedByUser: true, ...over };
}

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'slt-'));
});

describe('createFileTicketProvider', () => {
  it('creates a ticket file on first submit', async () => {
    const p = createFileTicketProvider(dir);
    const r = await p.createTicket(req({}));
    expect(r.deduped).toBe(false);
    expect(r.provider).toBe('file');
    expect(fs.existsSync(path.join(dir, `${r.id}.md`))).toBe(true);
  });

  it('dedupes on identical hash, returns the same id', async () => {
    const p = createFileTicketProvider(dir);
    const a = await p.createTicket(req({ dedupeHash: 'same' }));
    const b = await p.createTicket(req({ dedupeHash: 'same' }));
    expect(b.deduped).toBe(true);
    expect(b.id).toBe(a.id);
  });

  it('creates distinct tickets for distinct hashes', async () => {
    const p = createFileTicketProvider(dir);
    const a = await p.createTicket(req({ dedupeHash: 'x' }));
    const b = await p.createTicket(req({ dedupeHash: 'y' }));
    expect(b.id).not.toBe(a.id);
  });

  it('blocks write without human confirmation (injection defense)', async () => {
    const p = createFileTicketProvider(dir);
    await expect(p.createTicket(req({ confirmedByUser: false }))).rejects.toThrow(
      /사람 확인|HUMAN_CONFIRM/,
    );
  });

  it('assigns distinct ids under concurrent submits (no lost update)', async () => {
    const p = createFileTicketProvider(dir);
    const results = await Promise.all([
      p.createTicket(req({ dedupeHash: 'c1' })),
      p.createTicket(req({ dedupeHash: 'c2' })),
      p.createTicket(req({ dedupeHash: 'c3' })),
    ]);
    const ids = new Set(results.map((r) => r.id));
    expect(ids.size).toBe(3); // 동시 3건 → 서로 다른 ID
  });
});
