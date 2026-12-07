/**
 * BYO-LLM (Bring Your Own LLM) Browser-Native Provider Engine
 * User Sovereignty: API keys are kept strictly in browser session memory / sessionStorage
 * and sent ONLY directly from the user's browser to their selected model endpoint.
 */

const SESSION_KEY = "triageweb_byo_llm_config_v1";

export const DEFAULT_LLM_CONFIG = {
  provider: "simulator", // simulator | openai | openai-compatible | gemini | anthropic | ollama
  apiKey: "",
  model: "gpt-4o-mini",
  baseUrl: "https://api.openai.com/v1"
};

export const PROVIDER_PRESETS = {
  simulator: {
    label: "Zero-Key Judge Simulator (Built-In)",
    defaultModel: "deterministic-agentic-sim-v1",
    defaultBaseUrl: "local://browser-runtime",
    needsKey: false,
    note: "Runs full multi-agent orchestration, peer consent, and WebMCP state updates offline with zero API keys."
  },
  openai: {
    label: "OpenAI (Direct Browser BYO-Key)",
    defaultModel: "gpt-4o-mini",
    defaultBaseUrl: "https://api.openai.com/v1",
    needsKey: true,
    note: "Calls OpenAI Chat Completions directly from your browser tab."
  },
  "openai-compatible": {
    label: "Mozilla Otari / OpenAI-Compatible Endpoint",
    defaultModel: "gpt-4o-mini",
    defaultBaseUrl: "https://api.openrouter.ai/api/v1",
    needsKey: true,
    note: "Compatible with Mozilla Otari, OpenRouter, Groq, Together, or any OpenAI-compatible gateway."
  },
  gemini: {
    label: "Google Gemini (REST API)",
    defaultModel: "gemini-2.5-flash",
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
    needsKey: true,
    note: "Calls Gemini generateContent directly using your personal Gemini API key."
  },
  anthropic: {
    label: "Anthropic Claude (Browser CORS)",
    defaultModel: "claude-3-5-haiku-latest",
    defaultBaseUrl: "https://api.anthropic.com/v1",
    needsKey: true,
    note: "Uses Anthropic direct-browser header with your session-only API key."
  },
  ollama: {
    label: "Local Ollama (100% Private Localhost)",
    defaultModel: "llama3.2",
    defaultBaseUrl: "http://localhost:11434/v1",
    needsKey: false,
    note: "Runs against your local Ollama instance (requires OLLAMA_ORIGINS='*')."
  }
};

export function loadLlmConfig() {
  try {
    const raw = globalThis.sessionStorage?.getItem(SESSION_KEY);
    if (!raw) return { ...DEFAULT_LLM_CONFIG };
    return { ...DEFAULT_LLM_CONFIG, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_LLM_CONFIG };
  }
}

export function saveLlmConfig(config) {
  try {
    globalThis.sessionStorage?.setItem(SESSION_KEY, JSON.stringify(config));
  } catch {
    // Headless / test environment without sessionStorage
  }
}

export function clearLlmConfig() {
  try {
    globalThis.sessionStorage?.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}

export async function callByoLlm(config, { systemPrompt, userPrompt, maxTokens = 500 }) {
  const provider = config?.provider || "simulator";
  if (provider === "simulator") {
    return null; // Orchestrator uses deterministic structured synthesis in simulator mode
  }

  if (provider === "openai" || provider === "openai-compatible" || provider === "ollama") {
    const base = (config.baseUrl || PROVIDER_PRESETS[provider].defaultBaseUrl).replace(/\/$/, "");
    const headers = { "Content-Type": "application/json" };
    if (config.apiKey) {
      headers.Authorization = `Bearer ${config.apiKey}`;
    }
    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: config.model || PROVIDER_PRESETS[provider].defaultModel,
        temperature: 0.2,
        max_tokens: maxTokens,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt }
        ]
      })
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`LLM HTTP ${res.status}: ${text.slice(0, 180)}`);
    }
    const json = await res.json();
    return json?.choices?.[0]?.message?.content?.trim() || "";
  }

  if (provider === "gemini") {
    const model = config.model || PROVIDER_PRESETS.gemini.defaultModel;
    const base = (config.baseUrl || PROVIDER_PRESETS.gemini.defaultBaseUrl).replace(/\/$/, "");
    const url = `${base}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(config.apiKey || "")}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: "user", parts: [{ text: userPrompt }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: maxTokens }
      })
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`Gemini HTTP ${res.status}: ${text.slice(0, 180)}`);
    }
    const json = await res.json();
    return json?.candidates?.[0]?.content?.parts?.map((p) => p.text).join("").trim() || "";
  }

  if (provider === "anthropic") {
    const base = (config.baseUrl || PROVIDER_PRESETS.anthropic.defaultBaseUrl).replace(/\/$/, "");
    const res = await fetch(`${base}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": config.apiKey || "",
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true"
      },
      body: JSON.stringify({
        model: config.model || PROVIDER_PRESETS.anthropic.defaultModel,
        max_tokens: maxTokens,
        system: systemPrompt,
        messages: [{ role: "user", content: userPrompt }]
      })
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`Anthropic HTTP ${res.status}: ${text.slice(0, 180)}`);
    }
    const json = await res.json();
    return json?.content?.map((c) => c.text).join("").trim() || "";
  }

  throw new Error(`Unsupported BYO-LLM provider: ${provider}`);
}
