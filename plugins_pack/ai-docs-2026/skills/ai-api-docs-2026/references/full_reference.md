# Полный справочник по API-документациям актуальных ИИ (декабрь 2026)

> **Дата верификации:** 16 декабря 2026 г.  
> **Назначение:** единая опорная инструкция по актуальным моделям, снятым legacy-ID, эндпоинтам, параметрам рассуждений (thinking/reasoning), кэшированию, тарифам и примерам SDK для всех ключевых LLM-провайдеров.

---

## Оглавление

1. [Общие архитектурные стандарты 2026 года](#1-общие-архитектурные-стандарты-2026-года)
2. [Сводная таблица миграции: устаревшие -> актуальные ID](#2-сводная-таблица-миграции-устаревшие---актуальные-id)
3. [DeepSeek (`api-docs.deepseek.com`)](#3-deepseek-api-docsdeepseekcom)
4. [OpenAI (`platform.openai.com`)](#4-openai-platformopenaicom)
5. [Anthropic Claude (`docs.anthropic.com` / `claude.com`)](#5-anthropic-claude-docsanthropiccom--claudecom)
6. [Google Gemini (`ai.google.dev`)](#6-google-gemini-aigoogledev)
7. [xAI Grok (`docs.x.ai`)](#7-xai-grok-docsxai)
8. [Alibaba Qwen (`DashScope / Model Studio`)](#8-alibaba-qwen-dashscope--model-studio)
9. [Mistral AI (`api.mistral.ai`)](#9-mistral-ai-apimistralai)
10. [Meta Llama (Open-Weights & Partner APIs)](#10-meta-llama-open-weights--partner-apis)
11. [Moonshot AI — Kimi (`api.moonshot.ai`)](#11-moonshot-ai--kimi-apimoonshotai)
12. [Zhipu AI — GLM / Z.AI (`api.z.ai` / `open.bigmodel.cn`)](#12-zhipu-ai--glm--zai-apizai--openbigmodelcn)
13. [Правило проверки свежести](#13-правило-проверки-свежести)

---

## 1. Общие архитектурные стандарты 2026 года

1. **Отказ от разделения chat / reasoner:** вместо отдельных веток (`deepseek-chat` vs `deepseek-reasoner`, `gpt-5` vs `o3`) провайдеры перешли на единые флагманские модели с управляемой глубиной рассуждений (`reasoning.effort`, `reasoning_effort`, `output_config.effort`, `thinking_level`).
2. **Контекст 1M токенов как базовый стандарт:** DeepSeek V4.1, GPT-6 (~1.05M), Claude 5.x, Gemini 3.8/4, Qwen 3.8/4, Kimi K3.1 и GLM-5.3/5.4 держат ~1M контекста (у Llama 4 Scout — до 10M).
3. **Переход на Stateful API:** классический `/v1/chat/completions` вытесняется **Responses API** (OpenAI, xAI, DeepSeek) и **Interactions API** (Google Gemini `/v1beta/interactions`) с нативным MCP, серверными инструментами и сохранением состояния рассуждений.
4. **Двойная совместимость (OpenAI + Anthropic Messages API):** DeepSeek и Alibaba Qwen предоставляют официальные Anthropic-совместимые эндпоинты для прямого подключения Anthropic SDK и агентных инструментов вроде Claude Code.

---

## 2. Сводная таблица миграции: устаревшие -> актуальные ID

| Провайдер | Устаревшие / снятые ID | Актуальная замена |
| :--- | :--- | :--- |
| **DeepSeek** | `deepseek-chat`, `deepseek-reasoner` (V3 / R1) | `deepseek-flash` (`DeepSeek-V4.1-Flash-1214`), `deepseek-v4-pro` (`DeepSeek-V4-Pro-0813`) |
| **OpenAI** | `gpt-5`, `gpt-5-mini`, `gpt-5-nano`, `gpt-5-pro`, `o3`, `o3-pro` | `gpt-6.3-astra`, `gpt-6.2-sol`, `gpt-6.1-terra`, `gpt-6-luna` |
| **Anthropic** | `claude-opus-4`, `claude-sonnet-4` | `claude-fable-5-2`, `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5` |
| **Google Gemini** | `gemini-2.5-pro`, `gemini-2.5-flash` | `gemini-4-carbon`, `gemini-4-neon`, `gemini-4-hydrogen`, `gemini-4-live`, `gemini-3.8-flash` |
| **Moonshot Kimi** | `moonshot-v1-*`, ранние K2 | `kimi-k3.1-pro`, `kimi-k3.1-pro-highspeed`, `kimi-k3` |

---

## 3. DeepSeek (`api-docs.deepseek.com`)

### 3.1. Модели и лимиты
Обе активные модели поддерживают **контекст 1M токенов** и **до 384K токенов вывода**.

| Model ID | Чекпоинт / версия | Vision | FIM | Responses / Anthropic API | Назначение |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `deepseek-flash` | `DeepSeek-V4.1-Flash-1214` | Да | Да (только non-thinking) | Да | Основная быстрая мультимодальная модель, код, агенты, JSON, tool calls, prefix completion |
| `deepseek-v4-pro` | `DeepSeek-V4-Pro-0813` | Нет | Нет | Да | Максимальное качество для тяжёлой логики, сложных инструкций и кодинга (текст/код) |

### 3.2. Базовые URL и совместимость
- **OpenAI-совместимый API:** `https://api.deepseek.com` (или `https://api.deepseek.com/v1`)
- **Anthropic-совместимый API:** `https://api.deepseek.com/anthropic`
  - Автомаппинг имён моделей на Anthropic-эндпоинте:
    - `claude-opus*` -> `deepseek-v4-pro` (тарификация по `deepseek-v4-pro`)
    - `claude-sonnet*` / `claude-haiku*` -> `deepseek-flash`

### 3.3. Thinking Mode и ограничения параметров
- По умолчанию **включён** с уровнем `high`.
- **Уровни effort:** `none` (отключает thinking), `low`, `high`, `max` (алиасы `minimal`, `medium`, `xhigh` маппятся автоматически).
- **Игнорируемые параметры в thinking-режиме:** `temperature`, `presence_penalty`, `frequency_penalty` (ошибку не бросают, но эффекта не имеют).
- **Поведение `top_p`:**
  - `deepseek-flash`: в thinking-режиме работает строго в диапазоне `0.95 – 1.0` (значения `< 0.95` поднимаются до `0.95`); в non-thinking фиксирован на `1.0`.
  - `deepseek-v4-pro`: в thinking-режиме пользовательский `top_p` игнорируется (`0.95` при включённых tool calls, иначе `1.0`); в non-thinking работает штатно.

### 3.4. Тарифы (за 1M токенов, Off-Peak / Peak)
- **Off-Peak:** 10:00 – 01:00 UTC следующих суток, а также все выходные и госпраздники КНР.
- **Peak (×2):** понедельник – пятница, 01:00 – 04:00 и 06:00 – 10:00 UTC (кроме праздников КНР).

| Модель | Тип токенов | Off-Peak | Peak |
| :--- | :--- | :--- | :--- |
| `deepseek-flash` | Input (Cache Hit) | $0.003 | $0.006 |
| `deepseek-flash` | Input (Cache Miss) | $0.15 | $0.30 |
| `deepseek-flash` | Output | $0.60 | $1.20 |
| `deepseek-v4-pro` | Input (Cache Hit) | $0.022 | $0.044 |
| `deepseek-v4-pro` | Input (Cache Miss) | $0.66 | $1.32 |
| `deepseek-v4-pro` | Output | $1.98 | $3.96 |

### 3.5. Примеры кода (DeepSeek)

**OpenAI SDK (Chat Completions + Thinking Control):**
```python
import os
from openai import OpenAI

client = OpenAI(
    api_key=os.environ["DEEPSEEK_API_KEY"],
    base_url="https://api.deepseek.com",
)

resp = client.chat.completions.create(
    model="deepseek-flash",
    messages=[
        {"role": "system", "content": "Be concise and accurate."},
        {"role": "user", "content": "Analyze this algorithm complexity."},
    ],
    reasoning_effort="high",  # "none" | "low" | "high" | "max"
    extra_body={"thinking": {"type": "enabled"}},
)
print(resp.choices[0].message.content)
```

**Responses API payload (JSON):**
```json
{
  "model": "deepseek-flash",
  "reasoning": { "effort": "high" },
  "input": "Your prompt here"
}
```

**Anthropic SDK (прямая маршрутизация на DeepSeek):**
```python
import os
import anthropic

client = anthropic.Anthropic(
    base_url="https://api.deepseek.com/anthropic",
    api_key=os.environ["DEEPSEEK_API_KEY"],
)

msg = client.messages.create(
    model="deepseek-v4-pro",  # или "claude-opus-5-5" -> автомаппинг в deepseek-v4-pro
    max_tokens=4096,
    output_config={"effort": "high"},  # "none" выключает thinking
    messages=[{"role": "user", "content": "Audit this C++ snippet."}],
)
print(msg.content)
```

---

## 4. OpenAI (`platform.openai.com`)

### 4.1. Актуальная линейка GPT-6
Единое окно контекста ~**1.05M токенов**, максимальный вывод **128K токенов**.

| Model ID | Назначение | Input / Output (за 1M) |
| :--- | :--- | :--- |
| `gpt-6.3-astra` | Максимальный ризонинг, глубокий ресёрч, сложный код и многошаговые агенты | $8 / $40 |
| `gpt-6.2-sol` | Основная сбалансированная продакшн-модель (рекомендуемая замена `gpt-5`/`o3`) | $2 / $10 |
| `gpt-6.1-terra` | Быстрое визуальное рассуждение, computer use, эффективная обработка текста | $1 / $5 |
| `gpt-6-luna` | Высоконагруженные, дешёвые, лёгкие задачи | $0.10 / $0.50 |

### 4.2. Особенности API
- **Основной эндпоинт:** **Responses API** (`POST https://api.openai.com/v1/responses`, в SDK `client.responses.create(...)`). Рекомендован вместо `chat.completions` для всех моделей рассуждения.
- **Контроль рассуждений:** `reasoning={"effort": "low" | "medium" | "high" | "max"}` (параметр `reasoning.mode` / `reasoning.effort`).
- **Встроенные инструменты:** `web_search`, `file_search`, computer use, нативный **MCP**.
- **Мониторинг депрекаций:** `GET /v1/models` (`list-models`) возвращает поле `shutdown_date`.

### 4.3. Пример кода (OpenAI Responses API)
```python
from openai import OpenAI

client = OpenAI()

response = client.responses.create(
    model="gpt-6.3-astra",  # или "gpt-6.2-sol"
    reasoning={"effort": "medium"},
    input=[
        {"role": "user", "content": "Extract deduplicated error codes from logs."}
    ],
)
print(response.output_text)
```

---

## 5. Anthropic Claude (`docs.anthropic.com` / `claude.com`)

### 5.1. Актуальная линейка Claude 5.x
Для всех моделей серии: **контекст 1M**, **макс. вывод 128K**, **срез знаний — июнь 2026**, нативный Vision, параллельный tool-use и **адаптивное мышление (Adaptive Thinking)**.

| Model ID | Назначение | Effort по умолчанию | Input / Output (за 1M) |
| :--- | :--- | :--- | :--- |
| `claude-fable-5-2` | Самые тяжёлые научные, логические и длинные агентные задачи | `high` | $8 / $40 |
| `claude-opus-5-5` | Рекомендованный флагман для долгого агентного кодинга | `medium` | $4 / $20 |
| `claude-sonnet-5-5` | Оптимальный баланс скорости и интеллекта на каждый день | `high` | $2 / $10 |
| `claude-haiku-5-5` | Массовая маршрутизация, классификация, извлечение, низкая задержка | `medium` | от $0.10 / $0.50 |

### 5.2. Управление адаптивным мышлением
- Вместо устаревших статических `budget_tokens` используется верхнеуровневый параметр **`output_config.effort`**.
- **Допустимые значения:** `low`, `medium`, `high`, `xhigh`, `max` (`max` снимает лимиты на глубину обдумывания).

### 5.3. Пример кода (Anthropic SDK)
```python
import anthropic

client = anthropic.Anthropic()

message = client.messages.create(
    model="claude-sonnet-5-5",
    max_tokens=4096,
    output_config={"effort": "high"},
    messages=[
        {"role": "user", "content": "Refactor this module safely with zero regressions."}
    ],
)
print(message.content)
```

---

## 6. Google Gemini (`ai.google.dev`)

### 6.1. Актуальные модели
- **Серия Gemini 4 (основная, без суффиксов Pro/Flash):**
  - `gemini-4-carbon` — максимальный ризонинг, сложная инженерия, наука, мультимодальный анализ, кибербезопасность.
  - `gemini-4-neon` — фронтирное качество с высокой скоростью для массовых сложных пайплайнов (код, наука).
  - `gemini-4-hydrogen` — повседневные задачи разработки и быстрые агенты.
  - `gemini-4-live` — реалтайм аудио/видео строго через WebSocket Live API (проактивное видео, тысячи пресетов голосов).
- **Серия Gemini 3 (высокоскоростная Flash-ветка):**
  - `gemini-3.8-flash` (и 3.7 Flash) — контекст 1M+, настраиваемый `thinking_level`, быстрый кодинг и агенты.

### 6.2. Архитектура API и ключевые параметры
- **Базовые URL:** `https://generativelanguage.googleapis.com/v1beta/` (новые агентные функции и WebSocket) и `/v1/`.
- **Единый эндпоинт:** **Interactions API** (`/v1beta/interactions`, в Python SDK `google-genai` -> `client.interactions.create(...)`).
- **`thinking_level`:** `"low"` (быстрое извлечение/форматирование) или `"high"` (глубокий аудит кода и многошаговая логика).
- **`media_resolution`:** явный контроль детализации и токенов для изображений/видео/PDF (`media_resolution_low`, `media_resolution_medium`, `media_resolution_high`).
- **Thought Signatures:** обязательные зашифрованные подписи рассуждений в многошаговых вызовах функций (Gemini 3 и выше) для целостности агентного состояния.
- **Живые доки для IDE/агентов:** `https://aistudio.google.com/llms.txt` и Gemini Docs MCP (`https://gemini-api-docs-mcp.dev`).

### 6.3. Пример кода (`google-genai` SDK)
```python
from google import genai

client = genai.Client()  # читает GEMINI_API_KEY из окружения

response = client.interactions.create(
    model="gemini-4-carbon",
    input="Audit this memory allocator for race conditions.",
)
print(response.output_text)
```

---

## 7. xAI Grok (`docs.x.ai`)

- **Базовый URL:** `https://api.x.ai/v1`
- **Эндпоинты:** основной `POST /v1/responses` + OpenAI-совместимый `/v1/chat/completions`.
- **Актуальные модели:**
  - `grok-4.7` — флагман (текст, код, нативный vision до 25 MiB, контекст 256K–500K+).
  - `grok-4.6`, `grok-420-reasoning` — дополнительные и ризонинг-чекпоинты.
  - Медиа: `grok-imagine-image` (Image 2.0), модели генерации видео и транскрибации речи.
- **Ключевые фичи:** уровни рассуждений `low` / `medium` / `high` / `xhigh`, prompt caching, встроенные серверные инструменты `web_search` и `x_search`.

**Пример запроса (cURL):**
```bash
curl https://api.x.ai/v1/responses \
  -H "Authorization: Bearer $XAI_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "grok-4.7",
    "input": "Analyze the latest bug report and suggest a patch."
  }'
```

---

## 8. Alibaba Qwen (`DashScope / Model Studio`)

### 8.1. Актуальные модели (контекст до 1M)
- **Флагманы (MoE, ризонинг, агенты):** `qwen4-max`, `qwen3.8-max`, `qwen3.7-max` (`qwen3.7-max-preview`).
- **Баланс (продакшн):** `qwen3.6-plus` / `qwen-plus` (также поддерживаются фиксированные даты вроде `qwen3.6-plus-2026-04-02`).
- **Быстрые / бюджетные:** `qwen3.8-flash`, `qwen3.6-flash` / `qwen-turbo`.
- **Специализированные и Open-Weight:** `qwen3.8-omni-flash` (реалтайм текст/аудио/видео), `qwen-image-2.1`, открытая `Qwen3-235B-A22B` (гибридный thinking / non-thinking).

### 8.2. Базовые URL (OpenAI и Anthropic совместимость)
- **Рекомендуемый прод-домен воркспейса:**
  - OpenAI: `https://{WorkspaceId}.{region}.maas.aliyuncs.com/compatible-mode/v1`
  - Anthropic: `https://{WorkspaceId}.{region}.maas.aliyuncs.com/apps/anthropic`
- **Общие региональные домены (OpenAI `/compatible-mode/v1` | Anthropic `/apps/anthropic`):**
  - Singapore (Intl): `https://dashscope-intl.aliyuncs.com/...`
  - Beijing (CN): `https://dashscope.aliyuncs.com/...`
  - Virginia (US): `https://dashscope-us.aliyuncs.com/...`
  - Hong Kong: `https://cn-hongkong.dashscope.aliyuncs.com/...`

### 8.3. Примеры кода (Qwen)
```python
from openai import OpenAI

client = OpenAI(
    api_key="YOUR_DASHSCOPE_API_KEY",
    base_url="https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
)
resp = client.chat.completions.create(
    model="qwen3.8-max",
    messages=[{"role": "user", "content": "Explain MoE routing trade-offs."}],
)
print(resp.choices[0].message.content)
```

---

## 9. Mistral AI (`api.mistral.ai`)

- **Базовый URL:** `https://api.mistral.ai/v1` (`/v1/chat/completions`, список доступных ID аккаунта через `GET /v1/models`).
- **Актуальные модели:**
  - `mistral-large-latest` (`mistral-large-4`) — гранулярный MoE-флагман под агентный кодинг, ИБ, логику и vision.
  - `mistral-small-latest` (Mistral Small 4, версионированные ID вида `mistral-small-2603` / `mistral-small-2506`) — компактная гибридная модель.
  - `Ministral 3` (3B, 8B, 14B) — локальные / edge-модели с минимальной задержкой.
  - **OCR:** `mistral-ocr-latest` (`ocr-4.1` / `mistral-ocr-2512`) — разметка документов с bounding-box абзацев и структурой.
  - **Речь (Voxtral):** `voxtral-mini-transcribe-3`, `voxtral-small-transcribe-3`, `voxtral-mini-transcribe-realtime-3`, `voxtral-mini-tts-3` (zero-shot voice cloning TTS).
- **Фичи API:** function calling, strict Structured Outputs / JSON Mode, Prompt Caching, Batch Processing, суверенный хостинг ЕС (GDPR / EU AI Act).

---

## 10. Meta Llama (Open-Weights & Partner APIs)

Распространяется с открытыми весами (Llama Community License) и через облака/агрегаторы (OpenRouter, Together AI, Fireworks, DeepInfra, Groq, Cloudflare, AWS Bedrock, Vertex AI):
- **`Llama 4 Maverick`** — нативно мультимодальная MoE (17B активных параметров, 128 экспертов); высокий уровень в коде, логике и vision при низкой цене.
- **`Llama 4 Scout`** — MoE (17B активных параметров, 16 экспертов), акцент на сверхдлинный контекст (**до 10M токенов**).
- **`Llama 3.3 70B`** — плотная (dense) текстовая модель для предсказуемых локальных и облачных развёртываний.
- **`Llama 3.2` (1B, 3B, 11B, 90B Vision)** — лёгкие on-device и edge-задачи.

---

## 11. Moonshot AI — Kimi (`api.moonshot.ai`)

- **Базовые URL (OpenAI-совместимый формат):**
  - Международный: `https://api.moonshot.ai/v1`
  - Китай (Mainland): `https://api.moonshot.cn/v1`
- **Актуальные модели:**
  - `kimi-k3.1-pro` — флагман класса ~3T параметров, контекст **1M**, нативный Vision, глубокий ризонинг, сложный код и долгие агенты.
  - `kimi-k3.1-pro-highspeed` — ускоренный вариант (в 2–3× выше throughput при сохранении качества).
  - `kimi-k3` — базовый флагман серии K3 (~2.8T) для анализа репозиториев и больших документов.
- **Устаревшие:** линейка `moonshot-v1-*` снята с официальной платформы.

---

## 12. Zhipu AI — GLM / Z.AI (`api.z.ai` / `open.bigmodel.cn`)

- **Базовые URL:**
  - Международный (Z.AI): `https://api.z.ai/api/paas/v4`
  - Китай (BigModel): `https://open.bigmodel.cn/api/paas/v4`
  - Спец. планы кодинга: `/api/coding/paas/v4`
- **Актуальные модели:**
  - `glm-5.4` и `glm-5.3` — флагманы (~744B всего / 40B активных), **1M lossless-контекст**, агентный кодинг и рассуждения.
  - `glm-5.3-flash` / `FlashX` — быстрые мультимодальные модели (текст, фото, видео, файлы), цена от ~$0.15–$0.37 за 1M input.
  - `glm-4.7-flash` — ультрабюджетный / free-tier вариант с контекстом 200K.
- **Фичи:** агрессивные скидки за контекстное кэширование и многоуровневая тарификация.

---

## 13. Правило проверки свежести

При работе в будущих сессиях:
1. Данный файл является авторитетной базой знаний по состоянию на **16 декабря 2026 года**.
2. Если пользователь спрашивает про релиз, смену тарифов или депрекацию после декабря 2026 года — выполни точечный `search_web` по официальному домену провайдера (`api-docs.deepseek.com`, `platform.openai.com`, `docs.anthropic.com`, `ai.google.dev`, `docs.x.ai`, `api.mistral.ai`) и при необходимости обнови этот файл и `rules/AGENTS.md`.
