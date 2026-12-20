---
name: ai-api-docs-2026
description: >-
  Complete reference manual for December 2026 official AI provider API documentations
  (DeepSeek V4.1, OpenAI GPT-6, Anthropic Claude 5.5/5.2, Google Gemini 4/3.8, xAI Grok 4.7,
  Alibaba Qwen 3.8/4, Mistral 4/OCR/Voxtral, Meta Llama 4, Moonshot Kimi K3.1, Zhipu GLM 5.4).
  Use when writing API integrations, migrating retired models, configuring reasoning/thinking
  parameters, or answering detailed SDK/pricing/endpoint questions across any AI provider.
---

# AI Provider API Documentation Reference (December 2026)

This skill bundles the full verified API reference manual for all major LLM providers as of December 16, 2026.

## When to Load Full Reference

The companion global rule (`rules/AGENTS.md`) already injects the compact model/endpoint matrix into every conversation. Read the full reference manual when the task requires:

1. Runnable Python, TypeScript, or cURL integration snippets for a specific provider.
2. Exact parameter edge cases (DeepSeek `top_p` and thinking constraints, Anthropic `output_config.effort` defaults per model, OpenAI Responses API payload shape, Gemini `Interactions API` + `Thought Signatures`, DashScope regional & workspace-dedicated domains).
3. Legacy-to-current migration mappings (`deepseek-chat`/`deepseek-reasoner`, `gpt-5`/`o3`, `claude-4`, `gemini-2.5`, `moonshot-v1`).
4. Detailed pricing, Off-Peak/Peak schedules, and Context Caching mechanics.

## Reference File

- Full documentation manual: [full_reference.md](./references/full_reference.md)

## Freshness Verification Rule

If the user asks about a brand-new model release, sudden deprecation, or pricing change after December 2026, run `search_web` against the official provider documentation domain listed in `full_reference.md` before finalizing code or recommendations.
