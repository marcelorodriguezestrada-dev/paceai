/**
 * PaceAI — Backend serverless para Groq
 * El modelo se elige en api/_groq.js
 */
import { groqChat } from "./_groq.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (!process.env.GROQ_API_KEY) {
    return res.status(500).json({ error: "GROQ_API_KEY no configurada en el servidor" });
  }

  const { messages, system, max_tokens = 1000 } = req.body;

  if (!messages || !Array.isArray(messages)) {
    return res.status(400).json({ error: "messages requerido" });
  }

  try {
    const result = await groqChat({
      model: req.body.model,
      max_tokens,
      ...(req.body.json ? { response_format: { type: "json_object" } } : {}),
      messages: system
        ? [{ role: "system", content: system }, ...messages]
        : messages,
    });

    if (!result.ok) {
      if (result.status === 429) {
        return res.status(429).json({
          error: result.daily
            ? "Se agotó el cupo diario de la IA (plan gratis de Groq). Probá de nuevo mañana o pasá a un plan pago en Groq."
            : "La IA está saturada (límite de uso de Groq). Esperá un minuto y probá de nuevo.",
          retryAfter: result.retryAfter,
          daily: !!result.daily,
        });
      }
      if (result.status === 401) {
        return res.status(500).json({ error: "GROQ_API_KEY inválida en el servidor" });
      }
      return res.status(502).json({ error: result.error });
    }

    return res.status(200).json({
      content: [{ type: "text", text: result.text }],
      finish_reason: result.finish_reason,
      model: result.model,
    });

  } catch (err) {
    console.error(`[chat] catch: ${err.message}`);
    return res.status(500).json({ error: err.message });
  }
}
