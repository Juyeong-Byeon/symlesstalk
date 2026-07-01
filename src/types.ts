// 도메인 타입 — 전 계층 공유 계약. any 미사용.

/** 위젯이 캡처한 실패한 네트워크 요청 */
export interface FailedRequest {
  method: string;
  url: string;
  status: number;
  /** 응답 헤더 x-request-id / traceparent (Codex 리뷰 P1: 이번 요청을 로그와 연결) */
  requestId?: string;
}

/** 위젯이 캡처한 화면 컨텍스트 (전부 신뢰불가 입력) */
export interface ScreenContext {
  route: string;
  consoleErrors: string[];
  failedRequests: FailedRequest[];
  /** 배포된 코드 SHA (에이전트가 이 버전 기준으로 reasoning) */
  deployedSha?: string;
}

export type Mode = 'easy' | 'eng';

/** 레포에서 뽑은 근거 라인 */
export interface EvidenceLine {
  repo: string;
  file: string;
  line: number;
  text: string;
}

/** 원인 후보 위치 */
export interface Candidate {
  file: string;
  line: number;
}

export type Severity = 'P1' | 'P2' | 'P3';

/** 백엔드가 돌려주는 구조화 진단 (렌더링 전) */
export interface Diagnosis {
  candidate: Candidate | null;
  confidence: number; // 0..1
  severity: Severity;
  whyEng: string;
  whyEasy: string;
  evidence: EvidenceLine[];
  backend: string;
}

/** 백엔드로 들어가는 입력 */
export interface DiagnoseInput {
  message: string;
  context: ScreenContext;
  seedEvidence: EvidenceLine[];
  snippets: Snippet[];
  repoAbsPath: string;
}

export interface Snippet {
  file: string;
  line: number;
  snippet: string;
}

/** 교체형 에이전트 백엔드 심(seam) */
export interface AgentBackend {
  readonly name: string;
  diagnose(input: DiagnoseInput): Promise<Diagnosis>;
}

/** 티켓 생성 요청 */
export interface TicketRequest {
  title: string;
  body: string;
  dedupeHash: string;
  /** 사람 확인을 거쳤는지 (프롬프트 인젝션 방어: write 게이트) */
  confirmedByUser: boolean;
}

/** 티켓 생성 결과 */
export interface TicketResult {
  id: string;
  url: string;
  deduped: boolean;
  provider: string;
}

/** 교체형 티켓 제공자 심(seam) */
export interface TicketProvider {
  readonly name: string;
  createTicket(req: TicketRequest): Promise<TicketResult>;
}
