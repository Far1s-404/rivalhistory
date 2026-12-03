/**
 * OpenAI-compatible chat client (spec section E/F).
 *
 * Works with any OpenAI-compatible endpoint. Groq is the default preset so a
 * free-tier Groq key works with only AI_PROVIDER=groq + AI_API_KEY set.
 * When AI is not configured every caller must surface an honest
 * "not configured" state - never fake output.
 */
import { env, aiConfigured } from "@/lib/env";

const PROVIDER_DEFAULTS: Record<string, { baseUrl: string; model: string }> = {
  groq: { baseUrl: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile" },
  openai: { baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini" },
};

export interface AiConfig {
  provider: string;
  baseUrl: string;
  model: string;
  apiKey: string;
}

export function resolveAiConfig(): AiConfig | null {
  if (!aiConfigured()) return null;
  const provider = env.ai.provider.toLowerCase();
  const preset = PROVIDER_DEFAULTS[provider];
  const baseUrl = (env.ai.baseUrl || preset?.baseUrl || "").replace(/\/+$/, "");
  const model = env.ai.model || preset?.model || "";
  if (!baseUrl || !model) return null;
  return { provider, baseUrl, model, apiKey: env.ai.apiKey };
}

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ChatResult {
  content: string;
  model: string;
  tokensInput: number | null;
  tokensOutput: number | null;
}

export async function chatCompletion(
  messages: ChatMessage[],
  opts: { maxTokens?: number; temperature?: number; jsonMode?: boolean } = {}
): Promise<ChatResult> {
  const cfg = resolveAiConfig();
  if (!cfg) throw new Error("AI is not configured");
  const body: Record<string, unknown> = {
    model: cfg.model,
    messages,
    temperature: opts.temperature ?? 0.2,
    max_tokens: opts.maxTokens ?? 900,
  };
  if (opts.jsonMode) body.response_format = { type: "json_object" };
  let res: Response;
  try {
    res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (e) {
    throw new Error(`AI provider unreachable: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`AI provider error ${res.status}${text ? `: ${text.slice(0, 200)}` : ""}`);
  }
  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
    model?: string;
  };
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new Error("AI provider returned empty content");
  }
  return {
    content,
    model: data.model || cfg.model,
    tokensInput: typeof data.usage?.prompt_tokens === "number" ? data.usage.prompt_tokens : null,
    tokensOutput: typeof data.usage?.completion_tokens === "number" ? data.usage.completion_tokens : null,
  };
}

/**
 * Tolerant JSON object extraction: strips code fences and leading/trailing
 * prose, then parses the first balanced {...} block. Returns null on failure.
 */
export function extractJsonObject(text: string): Record<string, unknown> | null {
  let s = text.trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) s = fence[1].trim();
  const start = s.indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < s.length; i++) {
    const ch = s[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        try {
          const parsed = JSON.parse(s.slice(start, i + 1));
          return parsed && typeof parsed === "object" && !Array.isArray(parsed)
            ? (parsed as Record<string, unknown>)
            : null;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}
