---
trigger: always_on
description: Always-on reference of current AI provider APIs, active/retired model IDs, endpoints, reasoning parameters, and pricing (verified 2026-12-16).
---

# Current AI API Reference (Verified: December 2026)

Use this baseline whenever answering questions, writing code, or selecting model IDs/endpoints for LLM APIs. Never recommend retired legacy model IDs (`deepseek-chat`, `deepseek-reasoner`, `gpt-5*`, `o3`, `o3-pro`, `claude-opus-4`, `claude-sonnet-4`, `gemini-2.5-*`, `moonshot-v1-*`) unless the user explicitly asks about legacy migration.

For complete SDK examples (Python/cURL), full migration matrices, and deep parameter specs, read:
`~/.gemini/config/plugins/ai-docs-2026/skills/ai-api-docs-2026/references/full_reference.md`

If the current date is noticeably later than December 2026 or the user asks about a newly announced release/deprecation, verify live documentation via `search_web` and update the reference if requested.

## 1. DeepSeek (`api-docs.deepseek.com`)
- **Retired:** `deepseek-chat`, `deepseek-reasoner` (V3 / R1).
- **Active Models (1M context, 384K max output):**
  - `deepseek-flash` (`DeepSeek-V4.1-Flash-1214`): native **Vision**, JSON, tools, Responses API, Anthropic API, chat prefix completion, FIM (non-thinking mode only).
  - `deepseek-v4-pro` (`DeepSeek-V4-Pro-0813`): heavy reasoning/coding, text/code only (no Vision), Responses API, Anthropic API, tools, JSON, prefix completion.
- **Endpoints:** OpenAI-compatible `https://api.deepseek.com` / `/v1`; Anthropic-compatible `https://api.deepseek.com/anthropic` (auto-maps `claude-opus*` -> `deepseek-v4-pro`, `claude-sonnet*`/`claude-haiku*` -> `deepseek-flash`).
- **Thinking Mode (ON by default at `high`):**
  - OpenAI/Responses: `reasoning={"effort": "high"}` or `reasoning_effort` (`none`/`low`/`high`/`max`) + `extra_body={"thinking": {"type": "enabled"}}`.
  - Anthropic format: `output_config`/`reasoning` effort (`none` disables thinking).
  - Constraints: in thinking mode, `temperature`, `presence_penalty`, `frequency_penalty` have no effect. On `deepseek-flash`, `top_p` only works in `[0.95, 1.0]` during thinking (fixed `1.0` in non-thinking). On `deepseek-v4-pro`, `top_p` is ignored in thinking (`0.95` with tools, else `1.0`), normal in non-thinking.
- **Pricing (per 1M tokens, Off-Peak / Peak x2):**
  - `deepseek-flash`: Cache Hit $0.003 / $0.006 | Cache Miss $0.15 / $0.30 | Out $0.60 / $1.20.
  - `deepseek-v4-pro`: Cache Hit $0.022 / $0.044 | Cache Miss $0.66 / $1.32 | Out $1.98 / $3.96.
  - Off-Peak: 10:00-01:00 UTC + weekends & Chinese holidays. Peak: Mon-Fri 01:00-04:00 & 06:00-10:00 UTC.

## 2. OpenAI (`platform.openai.com`)
- **Retired:** `gpt-5`, `gpt-5-mini`, `gpt-5-nano`, `gpt-5-pro`, `o3`, `o3-pro`.
- **Active GPT-6 Lineup (~1.05M context, 128K output):**
  - `gpt-6.3-astra` ($8 / $40) - frontier reasoning, deep research, agentic coding.
  - `gpt-6.2-sol` ($2 / $10) - default balanced production & general agent model.
  - `gpt-6.1-terra` ($1 / $5) - fast vision and computer use.
  - `gpt-6-luna` ($0.10 / $0.50) - high-volume lightweight tasks.
- **API Standard:** Prefer **Responses API** (`POST /v1/responses`, `client.responses.create(...)`) over Chat Completions; configure reasoning via `reasoning={"effort": "low"|"medium"|"high"|"max"}` (`reasoning.mode`); supports native web/file search, computer use, MCP; `list-models` includes `shutdown_date`.

## 3. Anthropic Claude (`docs.anthropic.com` / `claude.com`)
- **Retired/Legacy:** `claude-opus-4`, `claude-sonnet-4`.
- **Active Claude 5.x Lineup (1M context, 128K output, June 2026 cutoff, adaptive thinking):**
  - `claude-fable-5-2` ($8 / $40) - hardest reasoning, science, long-horizon agents (default effort: `high`).
  - `claude-opus-5-5` ($4 / $20) - long-running agentic coding/knowledge work (default effort: `medium`).
  - `claude-sonnet-5-5` ($2 / $10) - speed + intelligence balance (default effort: `high`).
  - `claude-haiku-5-5` (from $0.10 / $0.50) - routing/extraction/low-latency (default effort: `medium`).
- **API Standard:** `POST /v1/messages`; steer adaptive thinking with top-level `output_config={"effort": "low"|"medium"|"high"|"xhigh"|"max"}` instead of legacy manual `budget_tokens`.

## 4. Google Gemini (`ai.google.dev`)
- **Retired:** `gemini-2.5-pro`, `gemini-2.5-flash`.
- **Active Models:**
  - Gemini 4: `gemini-4-carbon` (max reasoning/code/science/security), `gemini-4-neon` (high-volume frontier), `gemini-4-hydrogen` (fast dev/agentic), `gemini-4-live` (WebSocket Live API audio/video).
  - Gemini 3: `gemini-3.8-flash` (1M+ context, fast coding/agents).
- **API Standard:** `google-genai` SDK + **Interactions API** (`/v1beta/interactions`, `client.interactions.create(...)`); base `https://generativelanguage.googleapis.com/v1beta/`. Controls: `thinking_level` (`low`/`high`), `media_resolution` (`media_resolution_low|medium|high`), encrypted **Thought Signatures** for multi-turn tool/agent execution. Live context: `https://aistudio.google.com/llms.txt` & Gemini Docs MCP.

## 5. xAI Grok (`docs.x.ai`)
- **Active Models:** `grok-4.7` (flagship, 256K-500K+ context, vision up to 25 MiB), `grok-4.6`, `grok-420-reasoning`, `grok-imagine-image` (Image 2.0), video/voice endpoints.
- **API:** `https://api.x.ai/v1/responses` (and OpenAI-compatible `/v1/chat/completions`); reasoning effort `low`/`medium`/`high`/`xhigh`; server-side `web_search` and `x_search`; prompt caching.

## 6. Alibaba Qwen, Mistral, Meta Llama, Moonshot Kimi, Zhipu GLM
- **Alibaba Qwen (DashScope / Model Studio):** `qwen4-max`, `qwen3.8-max`, `qwen3.7-max`, `qwen3.6-plus`/`qwen-plus`, `qwen3.8-flash`/`qwen3.6-flash`, `qwen3.8-omni-flash`, `qwen-image-2.1`, open-weight `Qwen3-235B-A22B`. Endpoints: OpenAI-compat `https://dashscope-intl.aliyuncs.com/compatible-mode/v1` (or workspace-dedicated `https://{WorkspaceId}.{region}.maas.aliyuncs.com/compatible-mode/v1`), Anthropic-compat `.../apps/anthropic`.
- **Mistral AI (`https://api.mistral.ai/v1`):** `mistral-large-latest` (`mistral-large-4`), `mistral-small-latest` (Mistral Small 4 / versioned `mistral-small-2603`), `Ministral 3` (3B/8B/14B), `mistral-ocr-latest` (`ocr-4.1`), `voxtral-mini-transcribe-3`, `voxtral-small-transcribe-3`, `voxtral-mini-transcribe-realtime-3`, `voxtral-mini-tts-3`. Check `GET /v1/models` for exact account IDs.
- **Meta Llama (open-weights / partner APIs):** `Llama 4 Maverick` (MoE 17B active / 128 experts, multimodal), `Llama 4 Scout` (MoE 17B active / 16 experts, up to 10M context), `Llama 3.3 70B`, `Llama 3.2` (1B/3B/11B/90B Vision).
- **Moonshot AI Kimi:** Global `https://api.moonshot.ai/v1`, CN `https://api.moonshot.cn/v1`. Active: `kimi-k3.1-pro` (3T class, 1M context, vision), `kimi-k3.1-pro-highspeed` (2-3x faster), `kimi-k3`. Legacy `moonshot-v1*` deprecated.
- **Zhipu AI GLM (Z.AI / BigModel):** Global `https://api.z.ai/api/paas/v4`, CN `https://open.bigmodel.cn/api/paas/v4` (coding plans: `/api/coding/paas/v4`). Active: `glm-5.4`, `glm-5.3` (1M context, ~744B/40B active), `glm-5.3-flash` / `FlashX` ($0.15-$0.37/1M in), budget `glm-4.7-flash` (200K).

## 7. Cross-Provider 2026 Architecture Shifts
1. Unified models with configurable reasoning depth (`reasoning_effort` / `output_config.effort` / `thinking_level`) replaced split chat vs. reasoner models.
2. 1M-token context + stateful **Responses / Interactions APIs** with native MCP and prompt caching replaced plain `/chat/completions`.
3. Anthropic Messages API compatibility is now a first-class standard on DeepSeek and Qwen alongside OpenAI compatibility.
