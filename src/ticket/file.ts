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
  // read-modify-write(index.json)를 프로세스 내에서 직렬화해 동시 요청의 ID 충돌/lost-update 방지.
  let queue: Promise<unknown> = Promise.resolve();

  return {
    name: 'file',
    createTicket(reqTicket: TicketRequest): Promise<TicketResult> {
      const run = queue.then((): TicketResult => {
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
      // 다음 작업은 이 작업 완료(성공/실패 무관) 후 실행. 게이트 rejection은 호출자에게만 전달.
      queue = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    },
  };
}
