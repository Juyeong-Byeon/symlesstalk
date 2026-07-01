# Symlesstalk — 작업 계획 (Work Plan)

사내 전용 "코드를 읽는 채널톡". 비개발 구성원이 화면에서 이상을 발견하면 그 자리에서
채팅을 열고, 에이전트가 FE/BE/인프라 소스를 직접 읽어 원인 지점을 추론하고, 눈높이에 맞춰
상담한 뒤, 클릭 한 번으로 Lark/GitHub 티켓을 만든다. 두뇌는 Claude/Codex.

상세 설계 및 인터랙티브 프로토타입: `symlesstalk-design.html`

---

## 확정된 결정 (Decisions)

1. **표면**: 사내 웹앱에 임베드되는 채널톡 스타일 위젯 (Shadow DOM). 브라우저 확장 아님.
2. **두뇌**: Claude/Codex **직접 연동**. MVP는 Claude 단일(CLI headless), Codex 교차검증은 Phase 2.
3. **Claude Tag 제외**: 아웃바운드 API·Lark 미지원 → 백엔드로 안 씀. Symlesstalk이 만든
   티켓을 소비하는 느슨한 연결로만(향후 Lark 지원/API 개방 시 에스컬레이션 팀원 재검토).
4. **레포 어그노스틱**: 프레임워크별 인덱서를 MVP에서 만들지 않는다. 위젯이 캡처한
   런타임 신호(실패 엔드포인트 경로, 소스맵 복원 파일 경로, 에러 문자열 — 전부 프레임워크
   중립 문자열)로 시딩 → 에이전트의 범용 ripgrep/read 탐색. 인덱싱은 Phase 2 속도 최적화.
5. **모드**: 비개발자(비유·안심 톤) / 엔지니어(file:line·근본원인·수정안). 진단은 구조화
   JSON 하나, 렌더링만 모드별로 분기.

---

## 레포 어그노스틱 — 교체 가능한 심(seam) 5개

| Seam             | 역할                       | 가정 없음                          |
| ---------------- | -------------------------- | ---------------------------------- |
| `RepoSource`     | 임의 git remote clone/pull | 언어·프레임워크 무관               |
| `ContextSource`  | 브라우저 신호 수집         | React Fiber는 옵션, 없으면 degrade |
| `AgentBackend`   | claude \| codex            | 공통 인터페이스                    |
| `TicketProvider` | github \| lark             | 공통 인터페이스                    |
| `AuthProvider`   | OIDC/SSO                   | 사내 IdP 무관                      |

---

## 아키텍처

```
[브라우저 위젯 SDK]  React · Shadow DOM · ContextSource · SSE
   │  SSE/WS (대화 + 컨텍스트 스냅샷)
[Gateway/API]  내부 SSO(OIDC) · 대화저장 · 스트리밍 · 레이트리밋
   │  작업 큐 (Redis)
[Agent Orchestrator]  라우터→진단→설명→리포트  (AgentBackend: claude|codex)
   │        └ [지식베이스]  fe/ be/ infra/ (read-only 볼륨) + (Phase2)코드 인덱스
[Integrations]  TicketProvider: GitHub / Lark  ·  중복제거
[Store]  Postgres(대화/진단/티켓) + Object Storage(스크린샷/로그)
[Observability]  트레이스 · 토큰 비용 · CS 지표
```

---

## 마일스톤

- **M0 · 스켈레톤** — monorepo(`widget`/`gateway`/`agent-worker`) + docker-compose(+postgres/redis)
- **M1 · 위젯 코어** — 채널톡 UX(Shadow DOM) + ContextSource(콘솔/네트워크/URL/스크린샷)
- **M2 · 게이트웨이** — SSE 스트리밍 + 대화 저장 + Auth 스텁
- **M3 · 에이전트 워커** — 임의 레포 read-only 마운트 + Claude CLI headless + 구조화 진단 JSON(file:line 근거)
- **M4 · 리포트** — TicketProvider 1종(GitHub) + 중복제거
- **M5 · 설정화** — 프로젝트 config 기반 레포 등록(어그노스틱) + 비개발자/엔지니어 모드

---

## 6개 전문가 관점 리뷰 (자체)

### Frontend

- 호스트 앱 몽키패칭(fetch/console) 안전성: 멱등·복원가능·이중패치 가드, CSP 대응(호스팅 번들+nonce).
- 스크린샷(html2canvas) 무겁고 cross-origin taint → 옵션·degrade. 링버퍼 용량 캡.
- 어그노스틱: React Fiber feature-detect, 없으면 selector+outerHTML. SPA 라우트는 history API 패치.
- PII 스크럽: 입력값/토큰 전송 전 마스킹 + redact 미리보기.

### Backend

- 긴 작업(10~60s) × SSE: 하트비트·타임아웃·재연결·백프레셔. job+resume 권장.
- 에이전트=서브프로세스: 리소스 제한·타임아웃 kill·동시성 캡·큐·웜풀.
- 티켓 생성 멱등성: dedup 해시 + idempotency key.
- 샌드박싱: read-only + LLM API 외 egress 차단(최소권한).

### Ops / Infra

- 레포는 이미지에 굽지 말고 볼륨 마운트 + git pull(웹훅/크론). 임의 private remote clone 크리덴셜(GH App/deploy key) 관리가 핵심.
- 버전 핀: 위젯이 보낸 배포 SHA 기준 reasoning.
- egress allowlist(anthropic/openai만) · LLM 스펜드 캡 · 429 재시도/폴백.
- 관측: 토큰 비용 대시보드·트레이스·알림. 위젯 번들 CDN 캐시버스팅.

### PM

- 스코프 통제: MVP는 "깨진 화면→진단→티켓" 단일 루프를 한 레포에서 끝까지 증명 후 일반화.
- 지표 Day1 계측: 진단 정확도·디플렉션율·리포트→유효버그 전환·진단시간·대화당 비용.
- 디자인 파트너 1팀 확보.
- 데이터 정책: 내부코드/화면을 LLM API로 보냄 → zero-retention/API 약관 확인.

### SW Engineer

- 구조화 출력 강제(JSON 스키마 검증·재시도).
- file:line 환각 방지: 인용 파일/줄 실존 후검증, 없으면 확신도↓+핸드오프.
- LLM 테스트: record/replay 픽스처 + 골든셋 eval 하네스.
- 어그노스틱 seam을 인터페이스로 처음부터 추상화. 위젯↔게이트웨이 공유 타입(계약).

### CS

- 자신 있게 틀리지 않기: 확신도 게이팅 + "모르면 모른다" + 항상 휴먼 핸드오프.
- 과잉 자동종결 경계(디플렉션/에스컬레이션 밸런스 계측).
- 기대치 세팅(진행 내레이션) · 핸드오프 연속성(컨텍스트 전달) · 매 답변 피드백 루프.

---

## Codex 리뷰 반영 (수용한 P1)

Codex 독립 리뷰 결과, "repo-agnostic + 자동 file:line 단정"은 사실
"React SPA + REST 500 + 단일 BE + prod sourcemap + 단일 SHA" 해피패스였다. 수용한 교정:

1. **가치 명제 하향(가장 중요).** 소스에는 *가능한 원인*만 있고 *이번 요청의 원인*은
   로그/트레이스에 있다. 약속을 "원인 file:line" → **"원인 후보 + 근거"**(확신도 동반, 단정 금지)로 낮춘다.
2. **correlation ID / traceparent 캡처를 MVP로.** 위젯이 실패 응답 헤더에서 request id를 잡아
   티켓·진단에 싣는다. 라이브 로그 커넥터 연동은 Phase 2지만, id 캡처는 지금 한다.
3. **보안 2종 추가.** (a) 사용자 열람 권한 모델 — "레포 read-only"는 서버 권한이지 사용자 권한이
   아니다(비개발자가 소스/스택/env 간접 열람). (b) **프롬프트 인젝션 격리 + tool 권한 분리** —
   DOM/콘솔/응답 바디는 신뢰불가 입력, 에이전트는 티켓 write 권한을 가지므로 untrusted-context를
   데이터로 감싸고 write는 사람 확인 뒤에만.
4. **FE file:line 취약성 직시.** prod sourcemap 부재/React `_debugSource` 제거/SSR·Vue·Svelte에서
   Fiber 매핑 붕괴 → "옵션 degrade"가 아니라 가치의 상당부분이 함께 붕괴. MVP는 BE 진단을 1순위로,
   FE 소스 연결은 best-effort로 둔다.
5. **service/ownership catalog는 멀티레포 진입의 게이트.** 단일 레포 데모엔 불필요(이 부분만 Codex 과장),
   멀티레포로 가는 순간 필수 → Phase 2 critical path로 명시.

문서 정합성: 아래 DoD를 Phase 0(HTML)와 일치시킴. 프로토타입의 dual-engine 표기는 "MVP는 Claude 단일"로 정정.

## MVP Definition of Done (정직판)

첫 레포 = **REST 단일 BE**. 사내 페이지의 실제 500을 위젯이 자동 캡처(+ 응답 헤더의
correlation id) → 에이전트가 해당 레포(배포 SHA에 checkout)에서 **원인 후보 + 근거(file:line)**
를 확신도와 함께 제시(단정 아님) → 비개발자 언어로 설명 → 원클릭 GitHub 이슈 생성(중복제거)
→ 링크 반환. 이 루프가 한 레포에서 끝까지 동작.

명시적 범위 밖(정직): 정확 file:line 단정, prod sourcemap 의존, 멀티레포 catalog, 라이브 로그/트레이스 연동.

## 착수 전 미결 (Open)

1. 디자인 파트너 / 첫 레포 — 어느 팀·어느 BE 레포로 첫 루프를 증명할지?
2. 첫 티켓 타깃 — GitHub Issue 먼저(API 단순) vs Lark 먼저?
