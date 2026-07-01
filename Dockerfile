# Symlesstalk MVP — gateway + agent-worker(동일 프로세스) 이미지.
# 에이전트 백엔드로 Claude/Codex CLI를 함께 동봉(런타임 인증은 마운트/시크릿로 주입).
FROM node:22-slim

WORKDIR /app

# (선택) 에이전트 CLI 동봉 — AGENT_BACKEND=claude|codex 사용 시 필요.
# 인증(auth.json / API 키)은 이미지에 굽지 말고 런타임에 env/volume으로 주입.
#   RUN npm i -g @anthropic-ai/claude-code @openai/codex
# MVP 기본값(AGENT_BACKEND=stub)은 CLI 없이도 동작.

COPY package.json package-lock.json* ./
RUN npm ci

COPY . .
RUN npm run build:widget

ENV PORT=4000 AGENT_BACKEND=stub TICKET_PROVIDER=file
EXPOSE 4000

# 지식베이스 레포는 이미지에 굽지 말고 read-only 볼륨으로 마운트(레포 어그노스틱 + 최신성).
#   -v /path/to/target-repo:/app/sample-repo:ro
CMD ["npm", "start"]
