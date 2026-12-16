/**
 * PaceAI — Plan para un objetivo genérico (sin carrera del calendario)
 *
 * El corredor elige distancia (5K/10K/21K/42K), cuántas semanas quiere
 * entrenar (o usa las recomendadas según su nivel) y un tiempo objetivo
 * (propio o recomendado a partir de su marca en 1600m).
 * Devuelve un objeto "race" sintético compatible con el flujo normal de planes.
 */
import { useMemo, useState } from "react";

export const GENERIC_DISTANCES = [
  { id: "5K", km: 5, label: "5K" },
  { id: "10K", km: 10, label: "10K" },
  { id: "21K", km: 21.0975, label: "21K · Media" },
  { id: "42K", km: 42.195, label: "42K · Maratón" },
  { id: "SALUD", km: null, label: "🌱 Salud (amateur)" },
];

// Semanas recomendadas por distancia y nivel
const RECOMMENDED_WEEKS = {
  "5K": { principiante: 8, moderado: 6, avanzado: 6 },
  "10K": { principiante: 10, moderado: 8, avanzado: 8 },
  "21K": { principiante: 14, moderado: 12, avanzado: 10 },
  "42K": { principiante: 20, moderado: 18, avanzado: 16 },
  SALUD: { principiante: 12, moderado: 8, avanzado: 8 },
};

export const recommendWeeks = (distId, level) =>
  RECOMMENDED_WEEKS[distId]?.[level] ?? RECOMMENDED_WEEKS[distId]?.principiante ?? 8;

const parseTime = (str) => {
  const parts = String(str || "").trim().split(":").map(Number);
  if (parts.some((n) => Number.isNaN(n))) return null;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return null;
};

const fmtTime = (secs) => {
  const s = Math.round(secs);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
};

/** Tiempo estimado (fórmula de Riegel) a partir de la marca en 1600m. */
export const recommendGoalTime = (time1600, km) => {
  if (!km) return null;
  const t = parseTime(time1600);
  if (!t || t <= 0) return null;
  // Riegel; exponente más conservador en maratón para corredores amateurs
  return fmtTime(t * Math.pow(km / 1.6, km > 30 ? 1.08 : 1.06));
};

const isValidTime = (str) => {
  const t = parseTime(str);
  return !!t && t > 0 && /^\d{1,2}(:\d{2}){1,2}$/.test(String(str).trim());
};

/** Arma la "carrera" sintética que consume el generador de planes. */
export const buildGenericRace = ({ distId, weeks, goalTime }) => {
  const dist = GENERIC_DISTANCES.find((d) => d.id === distId) || GENERIC_DISTANCES[0];
  // El día objetivo cae en el último día de la semana N contando desde hoy,
  // así el generador calcula exactamente N semanas.
  const target = new Date();
  target.setHours(12, 0, 0, 0);
  target.setDate(target.getDate() + weeks * 7 - 1);
  const date = `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, "0")}-${String(target.getDate()).padStart(2, "0")}`;
  if (dist.id === "SALUD") {
    return {
      id: `health_${Date.now()}`,
      name: "Plan Salud · Correr por bienestar",
      distance: "Salud",
      date,
      terrain: "A elección",
      weather: "Variable",
      location: "Donde te quede cómodo",
      isGeneric: true,
      isHealth: true,
      goalTime: "",
    };
  }
  return {
    id: `generic_${dist.id}_${Date.now()}`,
    name: `Objetivo ${dist.label}`,
    distance: dist.id,
    date,
    terrain: "Asfalto (genérico)",
    weather: "Variable",
    location: "A elección del corredor",
    isGeneric: true,
    goalTime: goalTime || "",
  };
};

const chip = (active) => ({
  background: active ? "rgba(255,69,0,.15)" : "var(--bg3)",
  border: `1px solid ${active ? "var(--or)" : "var(--bd)"}`,
  color: active ? "var(--or)" : "var(--tx)",
  borderRadius: 8,
  padding: "9px 14px",
  fontWeight: 700,
  fontSize: ".85rem",
  cursor: "pointer",
  fontFamily: "var(--fb)",
});

const label = {
  fontSize: ".72rem",
  color: "var(--mu)",
  textTransform: "uppercase",
  letterSpacing: "0.08em",
  fontWeight: 700,
  margin: "14px 0 8px",
};

const input = {
  background: "var(--bg3)",
  border: "1px solid var(--bd)",
  color: "var(--tx)",
  borderRadius: 8,
  padding: "9px 12px",
  fontFamily: "var(--fb)",
  fontSize: ".9rem",
  width: 120,
};

export default function GenericGoalPlan({ profile, onGenerate, disabled }) {
  const level = profile?.level || "principiante";
  const [open, setOpen] = useState(false);
  const [distId, setDistId] = useState("10K");
  const [weeksMode, setWeeksMode] = useState("auto"); // auto | custom
  const [customWeeks, setCustomWeeks] = useState("");
  const [timeMode, setTimeMode] = useState("auto"); // auto | custom
  const [customTime, setCustomTime] = useState("");
  const [err, setErr] = useState("");

  const dist = GENERIC_DISTANCES.find((d) => d.id === distId);
  const isHealth = distId === "SALUD";
  const recWeeks = recommendWeeks(distId, level);
  const recTime = useMemo(
    () => recommendGoalTime(profile?.time1600, dist.km),
    [profile?.time1600, dist.km],
  );

  const submit = () => {
    setErr("");
    let weeks = recWeeks;
    if (weeksMode === "custom") {
      weeks = parseInt(customWeeks, 10);
      if (!weeks || weeks < 4 || weeks > 30) {
        setErr("Elegí entre 4 y 30 semanas.");
        return;
      }
    }
    let goalTime = recTime || "";
    if (isHealth) goalTime = "";
    else if (timeMode === "custom") {
      if (!isValidTime(customTime)) {
        setErr("Escribí el tiempo como mm:ss o h:mm:ss (ej. 52:30 o 1:55:00).");
        return;
      }
      goalTime = customTime.trim();
    }
    onGenerate(buildGenericRace({ distId, weeks, goalTime }));
  };

  if (!open) {
    return (
      <div
        style={{
          background: "var(--bg2)",
          border: "1px dashed var(--bd)",
          borderRadius: 12,
          padding: "14px 18px",
          marginBottom: 20,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <div>
          <div style={{ fontWeight: 700, fontSize: ".95rem" }}>¿No encontrás tu carrera?</div>
          <div style={{ fontSize: ".82rem", color: "var(--mu)" }}>
            Generá un plan para 5K, 10K, 21K, 42K o para correr por salud, sin elegir una carrera.
          </div>
        </div>
        <button className="btns" style={{ padding: "10px 18px" }} onClick={() => setOpen(true)}>
          🎯 Plan por distancia
        </button>
      </div>
    );
  }

  return (
    <div
      style={{
        background: "var(--bg2)",
        border: "1px solid var(--or)",
        borderRadius: 12,
        padding: "16px 18px",
        marginBottom: 20,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div
          style={{
            fontSize: ".72rem",
            color: "var(--or)",
            fontWeight: 700,
            textTransform: "uppercase",
            letterSpacing: "0.1em",
          }}
        >
          Plan por distancia (sin carrera)
        </div>
        <button
          onClick={() => setOpen(false)}
          style={{ background: "none", border: "none", color: "var(--mu)", cursor: "pointer", fontSize: "1rem" }}
          aria-label="Cerrar"
        >
          ✕
        </button>
      </div>

      <div style={label}>Objetivo</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {GENERIC_DISTANCES.map((d) => (
          <button key={d.id} style={chip(distId === d.id)} onClick={() => setDistId(d.id)}>
            {d.label}
          </button>
        ))}
      </div>

      <div style={label}>Duración del plan</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <button style={chip(weeksMode === "auto")} onClick={() => setWeeksMode("auto")}>
          Recomendado: {recWeeks} semanas
        </button>
        <button style={chip(weeksMode === "custom")} onClick={() => setWeeksMode("custom")}>
          Elijo yo
        </button>
        {weeksMode === "custom" && (
          <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <input
              type="number"
              min={4}
              max={30}
              placeholder={String(recWeeks)}
              value={customWeeks}
              onChange={(e) => setCustomWeeks(e.target.value)}
              style={{ ...input, width: 80 }}
            />
            <span style={{ fontSize: ".85rem", color: "var(--mu)" }}>semanas</span>
          </span>
        )}
      </div>
      <div style={{ fontSize: ".75rem", color: "var(--mu)", marginTop: 6 }}>
        Recomendación para nivel {level}. Mínimo 4 semanas.
      </div>

      {isHealth ? (
        <div
          style={{
            marginTop: 14,
            background: "rgba(34,197,94,.08)",
            border: "1px solid rgba(34,197,94,.3)",
            borderRadius: 8,
            padding: "10px 12px",
            fontSize: ".82rem",
            lineHeight: 1.5,
          }}
        >
          🌱 <strong>Plan para correr por salud:</strong> sin carrera ni tiempo objetivo. Empieza
          combinando caminata y trote, siempre a ritmo cómodo, con fuerza básica y cada sesión
          explicada paso a paso (qué hacer y por qué te hace bien).
        </div>
      ) : (
        <>
      <div style={label}>Tiempo objetivo</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <button style={chip(timeMode === "auto")} onClick={() => setTimeMode("auto")}>
            {recTime ? `Recomendado: ${recTime}` : "Que lo defina el coach"}
          </button>
          <button style={chip(timeMode === "custom")} onClick={() => setTimeMode("custom")}>
            Elijo yo
          </button>
          {timeMode === "custom" && (
            <input
              placeholder={distId === "42K" || distId === "21K" ? "h:mm:ss" : "mm:ss"}
              value={customTime}
              onChange={(e) => setCustomTime(e.target.value)}
              style={input}
            />
          )}
        </div>
        {!recTime && timeMode === "auto" && (
          <div style={{ fontSize: ".75rem", color: "var(--mu)", marginTop: 6 }}>
            Cargá tu tiempo en 1600m en el perfil para recibir un tiempo recomendado.
          </div>
        )}
        </>
      )}

      {err && <div style={{ color: "var(--or)", fontSize: ".82rem", marginTop: 12 }}>{err}</div>}

      <button
        className="btnp"
        style={{ width: "100%", marginTop: 16 }}
        disabled={disabled}
        onClick={submit}
      >
        🤖 {isHealth ? "Generar mi plan de salud" : `Generar plan ${dist.label}`}
      </button>
    </div>
  );
}
