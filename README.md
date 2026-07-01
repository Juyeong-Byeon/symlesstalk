# Symlesstalk

사내 전용 "코드를 읽는 채널톡". 비개발 구성원이 화면에서 이상을 발견하면 그 자리에서
채팅을 열고, 에이전트가 소스 레포를 read-only로 읽어 **가장 그럴듯한 원인 후보 + 근거(file:line)**
를 확신도와 함께 짚어주고, 클릭 한 번으로 티켓을 만든다. 두뇌는 Claude/Codex(교체형).

- 설계·프로토타입: [`symlesstalk-design.html`](./symlesstalk-design.html) (브라우저로 열기)
- 작업 계획·의사결정·리뷰: [`WORKPLAN.md`](./WORKPLAN.md)

## 빠른 시작

```bash
npm install
npm start           # 위젯 번들 빌드 후 http://localhost:4000/demo/ 로 서빙
```

데모 화면에서 상태값을 **비우고** "주문 목록 불러오기" → 실제 500 발생 →
우하단 💬 버블 → "주문 목록이 안 보여요" → 진단(원인 후보 + file:line) → 🎫 리포트.

### 에이전트 백엔드 선택

```bash
AGENT_BACKEND=stub   npm start   # 기본값. LLM 없이 근거 기반 결정적 진단(오프라인)
AGENT_BACKEND=claude npm start   # claude CLI headless (인증 필요)
AGENT_BACKEND=codex  npm start   # codex exec (인증 필요)
AGENT_BACKEND=auto   npm start   # claude → codex → stub 순 fallback
```

티켓: `TICKET_PROVIDER=file`(기본, `tickets/`에 마크다운) 또는 `github`(`GITHUB_REPO`, `gh auth` 필요).

## 개발

```bash
npm run test        # vitest (TDD)
npm run test:watch
npm run check       # format:check + lint(any 금지) + typecheck + test  ← 커밋 게이트
npm run lint
npm run typecheck
```

- **TypeScript strict**, ESLint `no-explicit-any` + `no-unsafe-*` 전면 금지, Prettier.
- 전 계층 TDD. 테스트는 `src/**/*.test.ts`.

## 구조 (repo-agnostic 심 5개)

```
public/widget/symlesstalk.ts   위젯(SDK) — Shadow DOM + 런타임 컨텍스트 캡처(콘솔/네트워크/req-id)
public/demo/                   데모 사내 앱(의도된 버그)
src/server.ts                  게이트웨이 — 정적 서빙 + 데모 API + /api/chat(SSE) + /api/report
src/agent/orchestrator.ts      근거수집 → 백엔드 → file:line 후검증(환각 방어) → 모드 렌더
src/agent/repoSource.ts        RepoSource(read-only, 경로 탈옥 차단) — 언어/프레임워크 무관
src/agent/backends/            AgentBackend: stub | claude | codex (+ fallback 체인)
src/ticket/                    TicketProvider: file | github (+ dedupe, 사람 확인 게이트)
src/security/sanitize.ts       시크릿 스크럽 + 프롬프트 인젝션 격리 + write 사람 확인
sample-repo/                   에이전트가 읽는 "외부 레포" 픽스처(= 실행 코드, 버그 포함)
```

## 보안 (Codex 리뷰 반영)

- 위젯이 캡처한 DOM/콘솔/응답은 **신뢰불가 입력** → `fenceUntrusted`로 격리, 시크릿 스크럽.
- 에이전트는 read-only. **티켓 write는 사용자가 버튼으로 확인한 뒤에만**(`confirmedByUser`).
- LLM이 준 `file:line`은 **실존 여부를 후검증**, 없으면 후보 폐기 + 확신도 하향(단정 금지).

## Docker

```bash
docker compose up --build      # http://localhost:4000/demo/
```

진단 대상 레포는 이미지에 굽지 말고 `-v /path/to/repo:/app/sample-repo:ro`로 마운트(어그노스틱·최신성).
`claude`/`codex` 백엔드는 CLI 인증을 볼륨/시크릿으로 주입.
