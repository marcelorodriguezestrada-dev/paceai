/**
 * PaceAI — Cliente Groq compartido por las funciones de /api
 * (los archivos que empiezan con "_" no son rutas en Vercel)
 *
 * Groq retiró llama-3.3-70b-versatile (ago 2026) y llama-4-scout (jul 2026).
 * Acá se centraliza qué modelo usar, para no tener IDs repartidos por el código.
 *   GROQ_MODEL (opcional): fuerza un modelo de texto para todo.
 */
const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";

export const DEFAULT_MODEL = "openai/gpt-oss-120b";

// Modelos de texto permitidos, en orden de preferencia para el fallback
const TEXT_MODELS = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"];

/** Decide el modelo a usar a partir del que pide el cliente. */
export function resolveModel(requested) {
  if (process.env.GROQ_MODEL) return process.env.GROQ_MODEL;
  return TEXT_MODELS.includes(requested) ? requested : DEFAULT_MODEL;
}

const isModelGone = (status, msg = "") =>
  status === 404 || /does not exist|decommissioned|model_not_found|no longer supported/i.test(msg);

async function callOnce(body) {
  const payload = { ...body };
  // gpt-oss es un modelo de razonamiento: con esfuerzo bajo responde rápido
  // y no gasta los max_tokens pensando.
  if (/gpt-oss/.test(payload.model) && !payload.reasoning_effort) {
    payload.reasoning_effort = "low";
  }
  const response = await fetch(GROQ_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => ({}));
  return { response, data };
}

/**
 * Llama a Groq. Si el modelo ya no existe, reintenta con los siguientes de la lista.
 * Devuelve { ok, status, error, text, finish_reason, model }.
 */
export async function groqChat(body) {
  const first = resolveModel(body.model);
  const candidates = [first, ...TEXT_MODELS.filter((m) => m !== first)];
  let last;
  for (const model of candidates) {
    const { response, data } = await callOnce({ ...body, model });
    if (response.ok && !data.error) {
      const choice = data.choices?.[0];
      return {
        ok: true,
        status: 200,
        text: choice?.message?.content || "",
        finish_reason: choice?.finish_reason,
        model,
      };
    }
    const error = data.error?.message || JSON.stringify(data);
    last = { ok: false, status: response.status, error, model };
    console.error(`[groq] ${model} → ${response.status}: ${error}`);
    if (!isModelGone(response.status, error)) break;
  }
  return last;
}
