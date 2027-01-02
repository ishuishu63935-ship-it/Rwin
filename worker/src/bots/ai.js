export const CHAT_MODELS = [
  "@cf/zai-org/glm-4.7-flash",
  "@cf/google/gemma-4-26b-a4b-it",
  "@cf/meta/llama-3.2-3b-instruct",
  "@cf/ibm-granite/granite-4.0-h-micro"
];

export const WHISPER_MODELS = [
  "@cf/openai/whisper-large-v3-turbo",
  "@cf/openai/whisper"
];

export function extractModelText(result) {
  if (!result) return "";
  if (typeof result === "string") return result.trim();
  if (typeof result.response === "string") return result.response.trim();
  const choice = result.choices?.[0]?.message?.content;
  if (typeof choice === "string") return choice.trim();
  if (Array.isArray(choice)) {
    return choice.map((part) => part?.text || "").join("").trim();
  }
  if (typeof result.result?.response === "string") return result.result.response.trim();
  return "";
}

export async function runChat(ai, messages, options = {}) {
  if (!ai || typeof ai.run !== "function") throw new Error("Workers AI is not bound");
  const models = options.models || CHAT_MODELS;
  let lastError = null;
  for (const model of models) {
    try {
      const result = await ai.run(model, {
        messages,
        max_tokens: options.maxTokens || 280,
        temperature: options.temperature ?? 0.7
      });
      const text = extractModelText(result);
      if (text) return { text, model };
    } catch (err) {
      lastError = err;
    }
  }
  throw new Error(lastError?.message || "Chat model failed");
}

function bytesToBase64(bytes) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export async function transcribeAudio(ai, audioBytes) {
  if (!ai || typeof ai.run !== "function") throw new Error("Workers AI is not bound");
  const bytes = audioBytes instanceof Uint8Array ? audioBytes : new Uint8Array(audioBytes || []);
  if (!bytes.byteLength) throw new Error("Empty audio");
  let lastError = null;

  try {
    const turbo = await ai.run("@cf/openai/whisper-large-v3-turbo", {
      audio: bytesToBase64(bytes),
      task: "transcribe"
    });
    const text = String(turbo?.text || turbo?.transcription_info?.text || "").trim();
    if (text) return { text, model: "@cf/openai/whisper-large-v3-turbo" };
  } catch (err) {
    lastError = err;
  }

  try {
    const basic = await ai.run("@cf/openai/whisper", {
      audio: [...bytes]
    });
    const text = String(basic?.text || "").trim();
    if (text) return { text, model: "@cf/openai/whisper" };
  } catch (err) {
    lastError = err;
  }

  throw new Error(lastError?.message || "Could not transcribe that voice note");
}

export async function summarizeHeadline(ai, title, description) {
  const fallback = String(description || title || "").replace(/\s+/g, " ").trim().slice(0, 140);
  if (!ai || typeof ai.run !== "function") return fallback || title;
  try {
    const { text } = await runChat(ai, [
      {
        role: "system",
        content: "Write one short neutral news summary under 20 words. No rumors, no opinion, no private-life gossip."
      },
      { role: "user", content: `${title}\n${description || ""}`.slice(0, 500) }
    ], { maxTokens: 40, temperature: 0.2 });
    return (text || fallback || title).replace(/\s+/g, " ").trim().slice(0, 160);
  } catch (_) {
    return fallback || title;
  }
}
