// 파일 기반 티켓 제공자 (기본값) — 주어진 dir에 마크다운 생성. dir 주입으로 테스트 격리.
import fs from 'node:fs';
import path from 'node:path';
import { requireHumanConfirm } from '../security/sanitize.ts';
import type { TicketProvider, TicketRequest, TicketResult } from '../types.ts';

type Index = Record<string, { id: string; url: string }>;

function loadIndex(indexPath: string): Index {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
    return typeof parsed === 'object' && parsed !== null ? (parsed as Index) : {};
  } catch {
    return {};
  }
}

export function createFileTicketProvider(dir: string): TicketProvider {
  const indexPath = path.join(dir, 'index.json');
  return {
    name: 'file',
    createTicket(reqTicket: TicketRequest): Promise<TicketResult> {
      // Promise 체인 안에서 실행해 동기 throw(사람 확인 게이트)도 rejection으로 전달.
      return Promise.resolve().then((): TicketResult => {
        requireHumanConfirm(reqTicket); // write 게이트
        fs.mkdirSync(dir, { recursive: true });
        const index = loadIndex(indexPath);
        const existing = index[reqTicket.dedupeHash];
        if (existing) return { ...existing, deduped: true, provider: 'file' };
        const id = 'SLT-' + String(Object.keys(index).length + 1001);
        const file = path.join(dir, `${id}.md`);
        fs.writeFileSync(file, `# ${id} — ${reqTicket.title}\n\n${reqTicket.body}\n`);
        const rec = { id, url: `file://${file}` };
        index[reqTicket.dedupeHash] = rec;
        fs.writeFileSync(indexPath, JSON.stringify(index, null, 2));
        return { ...rec, deduped: false, provider: 'file' };
      });
    },
  };
}
