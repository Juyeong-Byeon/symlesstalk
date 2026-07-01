// Symlesstalk 임베드 위젯 — 채널톡 UX. Shadow DOM 격리 + 런타임 컨텍스트 캡처.
// esbuild로 IIFE 번들 → /widget/symlesstalk.js. 데모 페이지가 <script>로 로드.
import type { Candidate, Diagnosis, Mode, ScreenContext } from '../../src/types.ts';

interface StreamEvent {
  type: 'step' | 'diagnosis' | 'error' | 'done';
  text?: string;
  message?: string;
  rendered?: string;
  diagnosis?: Diagnosis;
}

// ---- 컨텍스트 수집기 (신뢰불가 입력, 서버가 격리 처리) ----
const consoleErrors: string[] = [];
const failedRequests: ScreenContext['failedRequests'] = [];

function ring<T>(arr: T[], item: T, max = 10): void {
  arr.push(item);
  if (arr.length > max) arr.shift();
}

function installCapture(): void {
  const origError = console.error.bind(console);
  console.error = (...args: unknown[]): void => {
    ring(
      consoleErrors,
      args.map((a) => (a instanceof Error ? `${a.name}: ${a.message}` : String(a))).join(' '),
    );
    origError(...args);
  };
  window.addEventListener('error', (e: ErrorEvent) => {
    ring(consoleErrors, e.message);
  });

  const origFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url =
      typeof input === 'string' ? input : input instanceof Request ? input.url : input.toString();
    const method = (init?.method ?? 'GET').toUpperCase();
    try {
      const res = await origFetch(input, init);
      if (res.status >= 400) {
        ring(failedRequests, {
          method,
          url,
          status: res.status,
          requestId: res.headers.get('x-request-id') ?? undefined,
        });
      }
      return res;
    } catch (e) {
      // 네트워크/CORS 오류로 reject된 요청도 컨텍스트에 남긴다(status 0).
      ring(failedRequests, { method, url, status: 0 });
      throw e;
    }
  };
}

function snapshot(): ScreenContext {
  return {
    route: location.pathname,
    consoleErrors: [...consoleErrors],
    failedRequests: [...failedRequests],
  };
}

// ---- DOM 유틸 ----
function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  html?: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (html !== undefined) el.innerHTML = html;
  return el;
}

const STYLE = `
:host{all:initial}
*{box-sizing:border-box;font-family:-apple-system,"Apple SD Gothic Neo",sans-serif}
.launcher{position:fixed;right:24px;bottom:24px;width:60px;height:60px;border-radius:50%;border:none;
  background:linear-gradient(135deg,#6d8bff,#8b6dff);color:#fff;font-size:26px;cursor:pointer;
  box-shadow:0 10px 30px rgba(109,139,255,.45);z-index:2147483000}
.panel{position:fixed;right:24px;bottom:96px;width:380px;max-width:calc(100vw - 32px);height:560px;
  max-height:calc(100vh - 120px);background:#12151c;border:1px solid #222838;border-radius:18px;
  display:none;flex-direction:column;overflow:hidden;z-index:2147483000;box-shadow:0 24px 60px rgba(0,0,0,.5)}
.panel.open{display:flex}
.head{padding:14px 16px;background:linear-gradient(135deg,rgba(109,139,255,.18),rgba(139,109,255,.12));
  border-bottom:1px solid #222838;color:#e8ecf4}
.head b{font-size:15px}.head small{color:#9aa4b8;font-size:12px}
.modes{display:flex;gap:6px;margin-top:10px;background:#0c0f15;border:1px solid #222838;border-radius:10px;padding:4px}
.modes button{flex:1;background:none;border:none;color:#9aa4b8;font-size:12px;padding:6px;border-radius:7px;cursor:pointer}
.modes button.on{background:#6d8bff;color:#fff}
.ctx{display:flex;flex-wrap:wrap;gap:6px;padding:9px 14px;border-bottom:1px solid #222838;background:#0e1117}
.chip{font-size:11px;background:#1a1f2b;border:1px solid #222838;color:#9aa4b8;padding:3px 8px;border-radius:7px}
.chip.err{color:#ff6b6b;border-color:rgba(255,107,107,.3)}
.thread{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:10px}
.msg{max-width:88%;font-size:13.5px;line-height:1.55;padding:10px 12px;border-radius:13px;white-space:pre-wrap}
.bot{align-self:flex-start;background:#161a23;border:1px solid #222838;color:#e8ecf4}
.me{align-self:flex-end;background:#6d8bff;color:#fff}
.warn{color:#ffb454;font-size:11px;margin-bottom:6px}
.ev{font-family:ui-monospace,monospace;font-size:11.5px;color:#6d8bff;background:#0c0f15;border:1px solid #222838;
  padding:5px 8px;border-radius:6px;margin-top:6px;display:inline-block}
.cta{display:flex;gap:8px;margin-top:8px}
.cta button{flex:1;font-size:12.5px;font-weight:700;padding:9px;border-radius:9px;border:none;cursor:pointer}
.rep{background:linear-gradient(135deg,#6d8bff,#8b6dff);color:#fff}
.no{background:#161a23;color:#9aa4b8;border:1px solid #222838}
.ok{color:#3ecf8e;background:rgba(62,207,142,.1);border:1px solid rgba(62,207,142,.3);border-radius:9px;padding:9px;margin-top:6px;font-size:12.5px}
.composer{display:flex;gap:8px;padding:11px;border-top:1px solid #222838;background:#0e1117}
.composer input{flex:1;background:#161a23;border:1px solid #222838;border-radius:10px;padding:10px;color:#e8ecf4;font-size:13.5px;outline:none}
.composer button{background:#6d8bff;border:none;color:#fff;border-radius:10px;padding:0 14px;cursor:pointer}
`;

class Widget {
  private mode: Mode = 'easy';
  private lastDiagnosis: Diagnosis | null = null;
  private root: ShadowRoot;
  private panel: HTMLElement;
  private thread: HTMLElement;
  private ctxBar: HTMLElement;

  constructor() {
    const host = document.createElement('div');
    document.body.appendChild(host);
    this.root = host.attachShadow({ mode: 'open' });
    this.root.appendChild(h('style', {}, STYLE));

    const launcher = h('button', { class: 'launcher' }, '💬');
    launcher.addEventListener('click', () => this.toggle());
    this.root.appendChild(launcher);

    this.panel = h('div', { class: 'panel' });
    this.panel.appendChild(this.buildHead());
    this.ctxBar = h('div', { class: 'ctx' });
    this.panel.appendChild(this.ctxBar);
    this.thread = h('div', { class: 'thread' });
    this.panel.appendChild(this.thread);
    this.panel.appendChild(this.buildComposer());
    this.root.appendChild(this.panel);
  }

  private buildHead(): HTMLElement {
    const head = h(
      'div',
      { class: 'head' },
      '<b>Symlesstalk</b><br><small>화면 문제를 코드에서 짚어드려요</small>',
    );
    const modes = h('div', { class: 'modes' });
    const easy = h('button', { class: 'on' }, '🙂 쉽게');
    const eng = h('button', {}, '🛠️ 엔지니어');
    easy.addEventListener('click', () => {
      this.mode = 'easy';
      easy.classList.add('on');
      eng.classList.remove('on');
    });
    eng.addEventListener('click', () => {
      this.mode = 'eng';
      eng.classList.add('on');
      easy.classList.remove('on');
    });
    modes.append(easy, eng);
    head.appendChild(modes);
    return head;
  }

  private buildComposer(): HTMLElement {
    const c = h('div', { class: 'composer' });
    const input = h('input', { placeholder: '무엇이 이상한가요?' });
    const send = h('button', {}, '↑');
    const go = (): void => {
      const v = input.value.trim();
      if (!v) return;
      input.value = '';
      void this.ask(v);
    };
    send.addEventListener('click', go);
    input.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Enter') go();
    });
    c.append(input, send);
    return c;
  }

  private toggle(): void {
    this.panel.classList.toggle('open');
    if (this.panel.classList.contains('open')) this.refreshCtx();
    if (this.panel.classList.contains('open') && this.thread.childElementCount === 0) {
      this.addBot(
        '안녕하세요! 화면에서 이상한 점을 알려주세요. 지금 화면 정보는 자동으로 첨부돼요.',
      );
    }
  }

  private refreshCtx(): void {
    const ctx = snapshot();
    this.ctxBar.innerHTML = '';
    this.ctxBar.appendChild(h('span', { class: 'chip' }, ctx.route || '/'));
    if (ctx.consoleErrors.length)
      this.ctxBar.appendChild(
        h('span', { class: 'chip err' }, `⚠ 콘솔 ${String(ctx.consoleErrors.length)}`),
      );
    for (const r of ctx.failedRequests)
      this.ctxBar.appendChild(
        h('span', { class: 'chip err' }, `⚠ ${r.status} ${r.url.split('?')[0] ?? r.url}`),
      );
    const rid = ctx.failedRequests[0]?.requestId;
    if (rid) this.ctxBar.appendChild(h('span', { class: 'chip' }, `req-id: ${rid.slice(0, 8)}…`));
  }

  private addBot(text: string): HTMLElement {
    const el = h('div', { class: 'msg bot' });
    el.textContent = text; // 항상 텍스트로(코드/LLM 유래 문자열의 HTML 실행 차단)
    this.thread.appendChild(el);
    this.thread.scrollTop = this.thread.scrollHeight;
    return el;
  }
  private addMe(text: string): void {
    const el = h('div', { class: 'msg me' });
    el.textContent = text;
    this.thread.appendChild(el);
    this.thread.scrollTop = this.thread.scrollHeight;
  }

  private async ask(message: string): Promise<void> {
    this.addMe(message);
    this.refreshCtx();
    const stepBox = this.addBot('…');
    const context = snapshot();
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message, mode: this.mode, context }),
      });
      await this.readStream(res, stepBox);
    } catch {
      stepBox.textContent = '연결에 문제가 있어요. 잠시 후 다시 시도해주세요.';
    }
  }

  private async readStream(res: Response, stepBox: HTMLElement): Promise<void> {
    const reader = res.body?.getReader();
    if (!reader) return;
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const chunks = buf.split('\n\n');
      buf = chunks.pop() ?? '';
      for (const chunk of chunks) {
        const line = chunk.replace(/^data: /, '').trim();
        if (!line) continue;
        this.handleEvent(this.parseEvent(line), stepBox);
      }
    }
  }

  private parseEvent(line: string): StreamEvent {
    try {
      const o: unknown = JSON.parse(line);
      if (typeof o === 'object' && o !== null) {
        const r = o as Record<string, unknown>;
        return {
          type: (r['type'] as StreamEvent['type']) ?? 'done',
          text: typeof r['text'] === 'string' ? r['text'] : undefined,
          message: typeof r['message'] === 'string' ? r['message'] : undefined,
          rendered: typeof r['rendered'] === 'string' ? r['rendered'] : undefined,
          diagnosis: (r['diagnosis'] as Diagnosis | undefined) ?? undefined,
        };
      }
    } catch {
      /* ignore */
    }
    return { type: 'done' };
  }

  private handleEvent(ev: StreamEvent, stepBox: HTMLElement): void {
    if (ev.type === 'step' && ev.text) stepBox.textContent = `🔎 ${ev.text}`;
    else if (ev.type === 'error') stepBox.textContent = ev.message ?? '진단 실패';
    else if (ev.type === 'diagnosis' && ev.diagnosis) {
      this.lastDiagnosis = ev.diagnosis;
      this.renderDiagnosis(stepBox, ev.diagnosis, ev.rendered ?? '');
    }
  }

  private renderDiagnosis(box: HTMLElement, d: Diagnosis, rendered: string): void {
    box.innerHTML = '';
    box.appendChild(
      h(
        'div',
        { class: 'warn' },
        '⚠ 확정 아님 · 가장 그럴듯한 원인 후보예요 (서버 로그 req-id로 확인 필요)',
      ),
    );
    const body = h('div', {});
    body.textContent = rendered; // LLM 유래 문자열 → 텍스트로만(HTML 실행 차단)
    box.appendChild(body);
    if (d.candidate) {
      const ev = h('div', { class: 'ev' });
      ev.textContent = `${d.candidate.file}:${String(d.candidate.line)}`;
      box.appendChild(ev);
    }
    const cta = h('div', { class: 'cta' });
    const rep = h('button', { class: 'rep' }, '🎫 리포트');
    const no = h('button', { class: 'no' }, '🙋 담당자 연결');
    rep.addEventListener('click', () => void this.report(box, d));
    no.addEventListener('click', () =>
      this.addBot('담당 엔지니어에게 컨텍스트와 함께 연결해드릴게요. 🙋'),
    );
    cta.append(rep, no);
    box.appendChild(cta);
  }

  private async report(box: HTMLElement, d: Diagnosis): Promise<void> {
    const context = snapshot();
    const errorSignature =
      context.consoleErrors[0] ?? `HTTP ${String(context.failedRequests[0]?.status ?? '')}`;
    const candidate: Candidate | null = d.candidate;
    try {
      const res = await fetch('/api/report', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          title: `[${context.route}] ${errorSignature}`.slice(0, 120),
          severity: d.severity,
          errorSignature,
          context,
          candidate,
          confirmedByUser: true, // 사용자가 버튼을 눌러 확인 → write 게이트 통과
        }),
      });
      const r = (await res.json()) as { id?: string; url?: string; deduped?: boolean };
      const dup = r.deduped ? ' (이미 접수된 이슈와 동일 — 링크만)' : '';
      box.appendChild(h('div', { class: 'ok' }, `🎫 티켓 ${r.id ?? '?'} 생성됨${dup}`));
    } catch {
      box.appendChild(h('div', { class: 'ok' }, '리포트 전송에 실패했어요.'));
    }
  }
}

installCapture();
if (document.readyState === 'loading')
  document.addEventListener('DOMContentLoaded', () => new Widget());
else new Widget();
