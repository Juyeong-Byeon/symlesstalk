// RepoSource — 임의 레포를 read-only로 읽는 심(seam). 언어/프레임워크 가정 없음.
// 경로 탈옥 방지를 위해 설정된 repo 디렉터리 밖은 절대 읽지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import { repoPath } from '../config.ts';
import type { RepoConfig } from '../config.ts';
import type { EvidenceLine } from '../types.ts';

const TEXT_EXT = new Set([
  '.js',
  '.ts',
  '.jsx',
  '.tsx',
  '.mjs',
  '.cjs',
  '.py',
  '.go',
  '.rb',
  '.java',
  '.kt',
  '.rs',
  '.php',
  '.cs',
  '.json',
  '.yml',
  '.yaml',
]);
const IGNORE = new Set(['node_modules', '.git', 'dist', 'build', '.next', 'vendor', '__pycache__']);

export interface SearchOptions {
  maxPerTerm?: number;
}

function walk(dir: string, out: string[]): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE.has(entry.name)) continue;
    if (entry.isSymbolicLink()) continue; // 심볼릭 링크는 아예 따라가지 않음
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(abs, out);
    else if (TEXT_EXT.has(path.extname(entry.name))) out.push(abs);
  }
  return out;
}

function within(root: string, target: string): boolean {
  return target === root || target.startsWith(root + path.sep);
}

function jail(repo: RepoConfig, abs: string): string {
  const rp = repoPath(repo);
  const resolved = path.resolve(abs);
  // 1차: 문자열 경계 검사
  if (!within(rp, resolved)) {
    throw new Error('RepoSource: 경로 탈옥(jail) 차단 ' + abs);
  }
  // 2차: 심볼릭 링크 실경로 검사 (문자열 검사만으로는 symlink 탈옥을 못 막음)
  const realRoot = fs.realpathSync(rp);
  const realTarget = fs.realpathSync(resolved);
  if (!within(realRoot, realTarget)) {
    throw new Error('RepoSource: 심볼릭 링크 탈옥(jail) 차단 ' + abs);
  }
  return resolved;
}

export function search(
  repo: RepoConfig,
  terms: string[],
  { maxPerTerm = 8 }: SearchOptions = {},
): EvidenceLine[] {
  const rp = repoPath(repo);
  const files = walk(rp, []);
  const hits: EvidenceLine[] = [];
  for (const term of terms) {
    if (!term) continue;
    const needle = term.toLowerCase();
    let count = 0;
    for (const abs of files) {
      const rel = path.relative(rp, abs);
      const lines = fs.readFileSync(jail(repo, abs), 'utf8').split('\n');
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (line === undefined) continue;
        if (line.toLowerCase().includes(needle)) {
          hits.push({ repo: repo.name, file: rel, line: i + 1, text: line.trim() });
          if (++count >= maxPerTerm) break;
        }
      }
      if (count >= maxPerTerm) break;
    }
  }
  return hits;
}

export function readAround(repo: RepoConfig, relFile: string, line: number, ctx = 4): string {
  const abs = jail(repo, path.join(repoPath(repo), relFile));
  const lines = fs.readFileSync(abs, 'utf8').split('\n');
  const from = Math.max(0, line - 1 - ctx);
  const to = Math.min(lines.length, line + ctx);
  return lines
    .slice(from, to)
    .map((t, idx) => `${String(from + idx + 1).padStart(4)}  ${t}`)
    .join('\n');
}

// 파일:줄이 실제 레포에 존재하는지 검증 (LLM file:line 환각 방어)
export function lineExists(repo: RepoConfig, relFile: string, line: number): boolean {
  try {
    const abs = jail(repo, path.join(repoPath(repo), relFile));
    if (!fs.existsSync(abs)) return false;
    const count = fs.readFileSync(abs, 'utf8').split('\n').length;
    return Number.isInteger(line) && line >= 1 && line <= count;
  } catch {
    return false;
  }
}

// 위험 패턴(빈 배열 인덱싱, undefined 접근 등) — 언어 무관 텍스트 신호
export const RISK_PATTERNS: string[] = ['[0].', '!.', '.unwrap(', '.get(0)', 'as any'];
