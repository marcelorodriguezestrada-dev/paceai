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
  const retryAfter = parseFloat(response.headers.get("retry-after")) || null;
  return { response, data, retryAfter };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Límite diario (tokens/requests per day): esperar unos segundos no sirve
const isDailyLimit = (msg = "") => /per day|\(TPD\)|\(RPD\)/i.test(msg);

/**
 * Llama a Groq.
 * - Si el modelo ya no existe → prueba el siguiente de la lista.
 * - Si hay límite de uso (429) → prueba el siguiente modelo (cada modelo tiene
 *   su propio cupo) y, si todos están limitados, espera una vez lo que pide
 *   Groq (hasta MAX_WAIT_S) y reintenta.
 * Devuelve { ok, status, error, text, finish_reason, model, retryAfter, daily }.
 */
const MAX_WAIT_S = 20;

export async function groqChat(body) {
  const first = resolveModel(body.model);
  const candidates = process.env.GROQ_MODEL
    ? [first]
    : [first, ...TEXT_MODELS.filter((m) => m !== first)];
  let last;
  let waited = false;

  for (let i = 0; i < candidates.length; i++) {
    const model = candidates[i];
    const { response, data, retryAfter } = await callOnce({ ...body, model });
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
    const daily = isDailyLimit(error);
    last = { ok: false, status: response.status, error, model, retryAfter, daily };
    console.error(`[groq] ${model} → ${response.status}: ${error}`);

    if (isModelGone(response.status, error)) continue;
    if (response.status === 429) {
      if (i < candidates.length - 1) continue;
      // Todos los modelos limitados: si es límite por minuto, esperar y reintentar una vez
      const wait = retryAfter ?? 10;
      if (!waited && !daily && wait <= MAX_WAIT_S) {
        waited = true;
        await sleep(wait * 1000 + 500);
        i = -1; // volver a empezar por el primer modelo
        continue;
      }
    }
    break;
  }
  return last;
}
