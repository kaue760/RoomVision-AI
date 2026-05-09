import { useState, useRef, useEffect, useCallback, useMemo } from "react";

// ─────────────────────────────────────────────────────────────────────────────
// CONSTANTS
// ─────────────────────────────────────────────────────────────────────────────
const STORAGE_KEY = "roomvision_global_api_key_v2";
const ADMIN_PASSWORD = "kaue2201";
const MAX_IMAGES = 8;

const STYLES = [
  { id: "gamer-blue",   label: "Gamer Azul",    emoji: "💙", accent: "#00c3ff", bg: "#001a2e" },
  { id: "gamer-rgb",    label: "Gamer RGB",      emoji: "🌈", accent: "#ff00ff", bg: "#1a001a" },
  { id: "minimal",      label: "Minimalista",    emoji: "⬛", accent: "#c0c0c0", bg: "#111" },
  { id: "streamer",     label: "Streamer",       emoji: "🎥", accent: "#9d4edd", bg: "#12002a" },
  { id: "luxo",         label: "Luxo Gamer",     emoji: "👑", accent: "#ffd700", bg: "#1a1400" },
  { id: "dark",         label: "Quarto Dark",    emoji: "🖤", accent: "#666",    bg: "#0a0a0a" },
  { id: "tiktok",       label: "Setup TikTok",   emoji: "📱", accent: "#ff0050", bg: "#1a0010" },
  { id: "neon",         label: "Quarto Neon",    emoji: "🌟", accent: "#39ff14", bg: "#001a00" },
];

const TIERS = [
  { key: "barato",        label: "Econômico",     icon: "💚", color: "#39ff14", desc: "Custo-benefício" },
  { key: "intermediario", label: "Intermediário", icon: "💙", color: "#00c3ff", desc: "Equilíbrio ideal" },
  { key: "premium",       label: "Premium",       icon: "👑", color: "#ffd700", desc: "Máxima qualidade" },
];

// ─────────────────────────────────────────────────────────────────────────────
// STORAGE
// ─────────────────────────────────────────────────────────────────────────────
async function loadApiKey() {
  try { const r = await window.storage.get(STORAGE_KEY, true); return r?.value ?? ""; }
  catch { return ""; }
}
async function persistApiKey(key) {
  try { await window.storage.set(STORAGE_KEY, key, true); return true; }
  catch { return false; }
}

// ─────────────────────────────────────────────────────────────────────────────
// UTILITIES
// ─────────────────────────────────────────────────────────────────────────────
function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload  = () => resolve(r.result.split(",")[1]);
    r.onerror = () => reject(new Error("Falha ao ler imagem"));
    r.readAsDataURL(file);
  });
}

function getMediaType(file) {
  const m = { "image/png": "image/png", "image/webp": "image/webp", "image/gif": "image/gif" };
  return m[file.type] || "image/jpeg";
}

function fmtBRL(n) {
  if (!n && n !== 0) return "—";
  return Number(n).toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 0 });
}

function extractJSON(raw) {
  if (!raw) return null;
  let s = raw.replace(/```json\s*/gi, "").replace(/```\s*/g, "").trim();
  try { return JSON.parse(s); } catch {}
  const m = s.match(/\{[\s\S]*\}/);
  if (m) { try { return JSON.parse(m[0]); } catch {} }
  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// API
// ─────────────────────────────────────────────────────────────────────────────
async function claudeCall(apiKey, messages, system, maxTokens = 4000) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({ model: "claude-sonnet-4-20250514", max_tokens: maxTokens, system, messages }),
  });
  if (!res.ok) {
    const e = await res.json().catch(() => ({}));
    throw new Error(e?.error?.message || `HTTP ${res.status}`);
  }
  const d = await res.json();
  return d.content.map(b => b.text || "").join("");
}

async function dalleCall(apiKey, prompt) {
  const res = await fetch("https://api.openai.com/v1/images/generations", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": `Bearer ${apiKey}` },
    body: JSON.stringify({ model: "dall-e-3", prompt, n: 1, size: "1792x1024", quality: "hd", style: "vivid" }),
  });
  if (!res.ok) {
    const e = await res.json().catch(() => ({}));
    throw new Error(e?.error?.message || `DALL-E HTTP ${res.status}`);
  }
  const d = await res.json();
  return d.data?.[0]?.url ?? null;
}

// ─────────────────────────────────────────────────────────────────────────────
// ATOMS
// ─────────────────────────────────────────────────────────────────────────────
function GlowOrb({ x, y, color, size = 500 }) {
  return <div style={{ position: "fixed", left: x, top: y, width: size, height: size,
    background: `radial-gradient(circle, ${color}10 0%, transparent 70%)`,
    transform: "translate(-50%,-50%)", pointerEvents: "none", zIndex: 0 }} />;
}

function Badge({ children, color = "#00c3ff" }) {
  return <span style={{ display: "inline-flex", alignItems: "center", gap: 6,
    background: `${color}18`, border: `1px solid ${color}44`,
    borderRadius: 20, padding: "5px 14px", fontSize: 11,
    color, fontWeight: 700, letterSpacing: 1.5, textTransform: "uppercase" }}>{children}</span>;
}

function Card({ children, style = {}, glow, accent = "#00c3ff" }) {
  return <div style={{ background: "linear-gradient(145deg,#0c0c20,#080816)",
    border: `1px solid ${glow ? accent + "44" : "#ffffff0a"}`,
    borderRadius: 20, boxShadow: glow ? `0 0 40px ${accent}14, inset 0 1px 0 ${accent}14` : "0 4px 32px rgba(0,0,0,.5)",
    ...style }}>{children}</div>;
}

function Spinner({ size = 22, color = "#00c3ff" }) {
  return <div style={{ width: size, height: size, border: `3px solid ${color}30`,
    borderTop: `3px solid ${color}`, borderRadius: "50%",
    animation: "rv-spin .75s linear infinite", display: "inline-block" }} />;
}

function ProgressRing({ value, size = 86, stroke = 7, color = "#00c3ff" }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
    <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="#111130" strokeWidth={stroke} />
    <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={color} strokeWidth={stroke}
      strokeDasharray={c} strokeDashoffset={c - (value/100)*c}
      style={{ transition: "stroke-dashoffset .5s ease", strokeLinecap: "round" }} />
  </svg>;
}

// ─────────────────────────────────────────────────────────────────────────────
// BEFORE/AFTER SLIDER
// ─────────────────────────────────────────────────────────────────────────────
function BASlider({ beforeSrc, afterSrc }) {
  const [pos, setPos] = useState(50);
  const ref = useRef();
  const active = useRef(false);

  const move = useCallback((clientX) => {
    if (!ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    setPos(Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100)));
  }, []);

  return (
    <div ref={ref}
      onMouseDown={e => { active.current = true; move(e.clientX); }}
      onMouseMove={e => active.current && move(e.clientX)}
      onMouseUp={() => { active.current = false; }}
      onMouseLeave={() => { active.current = false; }}
      onTouchStart={e => move(e.touches[0].clientX)}
      onTouchMove={e => move(e.touches[0].clientX)}
      style={{ position: "relative", borderRadius: 16, overflow: "hidden",
        cursor: "col-resize", userSelect: "none", aspectRatio: "16/7", background: "#000", minHeight: 200 }}>

      <img src={afterSrc}  alt="Depois" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
      <div style={{ position: "absolute", inset: 0, overflow: "hidden", width: `${pos}%` }}>
        <img src={beforeSrc} alt="Antes" style={{ width: `${ref.current?.offsetWidth || 800}px`, height: "100%", objectFit: "cover" }} />
      </div>

      {/* Divider */}
      <div style={{ position: "absolute", top: 0, bottom: 0, left: `${pos}%`,
        width: 2, background: "linear-gradient(180deg,#00c3ff,#ff00ff)",
        transform: "translateX(-50%)", boxShadow: "0 0 16px #00c3ffaa" }}>
        <div style={{ position: "absolute", top: "50%", left: "50%",
          transform: "translate(-50%,-50%)", width: 38, height: 38, borderRadius: "50%",
          background: "linear-gradient(135deg,#00c3ff,#ff00ff)",
          display: "flex", alignItems: "center", justifyContent: "center",
          boxShadow: "0 0 20px #00c3ff", fontSize: 14, fontWeight: 900, color: "#fff" }}>⟺</div>
      </div>

      <div style={{ position: "absolute", bottom: 12, left: 12, background: "rgba(0,0,0,.78)",
        backdropFilter: "blur(6px)", borderRadius: 8, padding: "4px 12px",
        fontSize: 11, fontWeight: 900, color: "#fff", letterSpacing: 2 }}>ANTES</div>
      <div style={{ position: "absolute", bottom: 12, right: 12,
        background: "rgba(0,195,255,.2)", backdropFilter: "blur(6px)",
        border: "1px solid #00c3ff66", borderRadius: 8, padding: "4px 12px",
        fontSize: 11, fontWeight: 900, color: "#00c3ff", letterSpacing: 2 }}>DEPOIS</div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// SETTINGS MODAL
// ─────────────────────────────────────────────────────────────────────────────
function SettingsModal({ onClose, onSaved }) {
  const [phase, setPhase] = useState("lock");
  const [pass, setPass]   = useState("");
  const [passErr, setPassErr] = useState("");
  const [key, setKey]     = useState("");
  const [saving, setSaving]   = useState(false);
  const [saved, setSaved]     = useState(false);
  const passRef = useRef();
  const keyRef  = useRef();

  useEffect(() => { loadApiKey().then(setKey); setTimeout(() => passRef.current?.focus(), 80); }, []);

  function unlock() {
    if (pass === ADMIN_PASSWORD) { setPhase("admin"); setTimeout(() => keyRef.current?.focus(), 80); }
    else { setPassErr("Senha incorreta. Tente novamente."); setPass(""); passRef.current?.focus(); }
  }

  async function save() {
    if (!key.trim()) return;
    setSaving(true);
    const ok = await persistApiKey(key.trim());
    setSaving(false);
    if (ok) { setSaved(true); onSaved(key.trim()); setTimeout(() => { setSaved(false); onClose(); }, 1800); }
  }

  const isValidKey = key.startsWith("sk-");

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 9000,
      background: "rgba(0,0,0,.9)", backdropFilter: "blur(20px)",
      display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
      onClick={onClose}>
      <Card style={{ width: "100%", maxWidth: 460, padding: "36px 40px" }}
        glow accent="#00c3ff" onClick={e => e.stopPropagation()}>

        {/* Header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 28 }}>
          <div>
            <div style={{ fontSize: 10, color: "#00c3ff", fontWeight: 700, letterSpacing: 2.5, marginBottom: 6 }}>
              PAINEL DE CONTROLE
            </div>
            <div style={{ fontSize: 22, fontWeight: 900, color: "#fff" }}>
              {phase === "lock" ? "🔐 Acesso Restrito" : "⚙️ Configurações API"}
            </div>
          </div>
          <button onClick={onClose} style={{ background: "#ffffff0c", border: "1px solid #ffffff14",
            borderRadius: 10, width: 36, height: 36, color: "#666", cursor: "pointer",
            fontSize: 18, display: "flex", alignItems: "center", justifyContent: "center" }}>✕</button>
        </div>

        {phase === "lock" ? (
          <>
            <p style={{ color: "#555", fontSize: 13, marginBottom: 22, lineHeight: 1.7 }}>
              Esta área é restrita. Insira a senha de administrador para acessar as configurações da API.
            </p>
            <label style={INP.label}>Senha do administrador</label>
            <input ref={passRef} type="password" value={pass} placeholder="Digite a senha…"
              onChange={e => setPass(e.target.value)} onKeyDown={e => e.key === "Enter" && unlock()}
              style={INP.field} autoComplete="off" />
            {passErr && (
              <div style={{ marginTop: 10, background: "#ff000014", border: "1px solid #ff444430",
                borderRadius: 8, padding: "10px 14px", color: "#ff7777", fontSize: 13, display: "flex", gap: 8 }}>
                ⚠️ {passErr}
              </div>
            )}
            <button onClick={unlock}
              style={{ marginTop: 20, width: "100%", background: "linear-gradient(135deg,#00c3ff,#0066ff)",
                border: "none", borderRadius: 12, padding: "14px", color: "#fff",
                fontWeight: 800, fontSize: 15, cursor: "pointer", fontFamily: "inherit" }}>
              Entrar como Administrador
            </button>
          </>
        ) : (
          <>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 22,
              background: "#39ff1412", border: "1px solid #39ff1430", borderRadius: 10, padding: "12px 16px" }}>
              <span>✅</span>
              <div>
                <div style={{ color: "#39ff14", fontWeight: 700, fontSize: 13 }}>Administrador autenticado</div>
                <div style={{ color: "#555", fontSize: 11, marginTop: 1 }}>Acesso total ao painel</div>
              </div>
            </div>

            <label style={INP.label}>
              Chave de API{" "}
              <span style={{ color: "#333", fontWeight: 400, textTransform: "none", letterSpacing: 0 }}>
                (Anthropic sk-ant-... ou OpenAI sk-...)
              </span>
            </label>
            <div style={{ position: "relative" }}>
              <input ref={keyRef} type="password" value={key} placeholder="sk-ant-api03-... ou sk-proj-..."
                onChange={e => setKey(e.target.value)} onKeyDown={e => e.key === "Enter" && save()}
                style={{ ...INP.field, paddingRight: 44, fontFamily: "monospace", fontSize: 13, letterSpacing: 0.5 }} />
              {key.length > 3 && (
                <div style={{ position: "absolute", right: 14, top: "50%", transform: "translateY(-50%)",
                  width: 9, height: 9, borderRadius: "50%",
                  background: isValidKey ? "#39ff14" : "#ff4444",
                  boxShadow: `0 0 8px ${isValidKey ? "#39ff14" : "#ff4444"}` }} />
              )}
            </div>

            <div style={{ marginTop: 14, background: "#00c3ff08", border: "1px solid #00c3ff1a",
              borderRadius: 10, padding: "13px 15px", fontSize: 12, color: "#444", lineHeight: 1.7 }}>
              🔒 A chave é armazenada de forma compartilhada. Todos os usuários do site usarão automaticamente esta chave, sem precisar configurar nada individualmente.
            </div>

            <button onClick={save} disabled={saving || !isValidKey}
              style={{ marginTop: 16, width: "100%", display: "flex", alignItems: "center",
                justifyContent: "center", gap: 8,
                background: saved ? "linear-gradient(135deg,#39ff14,#00aa00)" : "linear-gradient(135deg,#00c3ff,#ff00ff)",
                border: "none", borderRadius: 12, padding: "14px",
                color: "#fff", fontWeight: 800, fontSize: 15, cursor: "pointer",
                opacity: (!isValidKey || saving) ? 0.4 : 1,
                transition: "background .4s", fontFamily: "inherit" }}>
              {saving ? <><Spinner size={16} color="#fff" /> Salvando…</> :
               saved  ? "✅ Salvo! Redirecionando…" : "💾 Salvar Chave API Globalmente"}
            </button>
          </>
        )}
      </Card>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// HOME
// ─────────────────────────────────────────────────────────────────────────────
function HomePage({ onStart }) {
  return (
    <div style={{ position: "relative", zIndex: 1 }}>
      <GlowOrb x="25%" y="20%" color="#00c3ff" size={700} />
      <GlowOrb x="80%" y="55%" color="#ff00ff" size={500} />

      {/* Hero */}
      <section style={{ textAlign: "center", padding: "84px 20px 64px", maxWidth: 780, margin: "0 auto" }}>
        <Badge>🤖 Powered by Claude AI + DALL-E 3</Badge>

        <h1 style={{ fontSize: "clamp(30px, 6vw, 62px)", fontWeight: 900, lineHeight: 1.1,
          margin: "28px 0 20px", letterSpacing: -2.5 }}>
          Transforme seu quarto em um
          <br />
          <span className="rv-gradient-text">Setup Gamer Épico</span>
        </h1>

        <p style={{ fontSize: 18, color: "#555", maxWidth: 500, margin: "0 auto 44px", lineHeight: 1.75 }}>
          Envie fotos do seu quarto. Nossa IA analisa o ambiente, gera uma
          visualização ultrarrealista e calcula o orçamento completo em reais.
        </p>

        <button onClick={onStart} className="rv-cta">
          <span>🚀</span> Transformar Meu Quarto
        </button>

        <div style={{ display: "flex", justifyContent: "center", gap: 52, marginTop: 64,
          flexWrap: "wrap", borderTop: "1px solid #ffffff07", paddingTop: 44 }}>
          {[
            { val: "8", unit: "Estilos", icon: "🎮" },
            { val: "4K", unit: "Ultrareal", icon: "🖼️" },
            { val: "3", unit: "Tiers BRL", icon: "💰" },
            { val: "IA", unit: "Análise", icon: "🔍" },
          ].map(s => (
            <div key={s.val} style={{ textAlign: "center", minWidth: 60 }}>
              <div style={{ fontSize: 13, marginBottom: 6 }}>{s.icon}</div>
              <div style={{ fontSize: 34, fontWeight: 900, color: "#00c3ff", lineHeight: 1 }}>{s.val}</div>
              <div style={{ fontSize: 10, color: "#333", marginTop: 5, letterSpacing: 1.5 }}>{s.unit}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Feature cards */}
      <section style={{ maxWidth: 900, margin: "0 auto 72px", padding: "0 16px" }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(210px,1fr))", gap: 16 }}>
          {[
            { icon: "🔍", color: "#00c3ff", title: "Análise Inteligente",
              desc: "A IA identifica móveis, iluminação, espaços livres, paredes e o estilo atual do quarto." },
            { icon: "🎨", color: "#ff00ff", title: "8 Estilos Gamer",
              desc: "Gamer Azul, RGB, Streamer, Luxo, TikTok, Neon e mais. Cada um com identidade única." },
            { icon: "🖼️", color: "#ffd700", title: "Imagem 4K HD",
              desc: "DALL-E 3 gera uma visualização ultrarrealista com iluminação e detalhes cinematográficos." },
            { icon: "💰", color: "#39ff14", title: "Orçamento Completo",
              desc: "Lista de compras dividida em Econômico, Intermediário e Premium com preços reais no Brasil." },
          ].map(f => (
            <Card key={f.title} glow accent={f.color}
              style={{ padding: "28px 24px", transition: "transform .25s" }} className="rv-feat-card">
              <div style={{ width: 50, height: 50, borderRadius: 13,
                background: `${f.color}18`, border: `1px solid ${f.color}28`,
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: 22, marginBottom: 18 }}>{f.icon}</div>
              <div style={{ fontSize: 15, fontWeight: 800, color: "#fff", marginBottom: 8 }}>{f.title}</div>
              <div style={{ fontSize: 13, color: "#444", lineHeight: 1.7 }}>{f.desc}</div>
            </Card>
          ))}
        </div>
      </section>

      {/* Style strip */}
      <section style={{ maxWidth: 900, margin: "0 auto 80px", padding: "0 16px" }}>
        <div style={{ textAlign: "center", marginBottom: 24 }}>
          <Badge color="#ff00ff">🎮 Estilos disponíveis</Badge>
        </div>
        <div style={{ display: "flex", gap: 10, overflowX: "auto",
          paddingBottom: 8, scrollbarWidth: "none", msOverflowStyle: "none" }}>
          {STYLES.map(s => (
            <div key={s.id} style={{ flexShrink: 0, width: 108,
              background: s.bg, border: `1px solid ${s.accent}44`,
              borderRadius: 14, padding: "18px 10px", textAlign: "center",
              boxShadow: `0 0 24px ${s.accent}16` }}>
              <div style={{ fontSize: 28, marginBottom: 8 }}>{s.emoji}</div>
              <div style={{ fontSize: 10, fontWeight: 700, color: s.accent, letterSpacing: 0.5 }}>{s.label}</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// APP PAGE
// ─────────────────────────────────────────────────────────────────────────────
function AppPage({ onResult, apiKey }) {
  const [images, setImages]     = useState([]);
  const [style, setStyle]       = useState(null);
  const [loading, setLoading]   = useState(false);
  const [progress, setProgress] = useState(0);
  const [pLabel, setPLabel]     = useState("");
  const [error, setError]       = useState("");
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef();
  const activeStyle = useMemo(() => STYLES.find(s => s.id === style), [style]);

  function addFiles(rawFiles) {
    const valid = Array.from(rawFiles).filter(f => f.type.startsWith("image/"));
    setImages(prev => {
      const next = [...prev, ...valid.map(f => ({ file: f, url: URL.createObjectURL(f) }))];
      return next.slice(0, MAX_IMAGES);
    });
  }

  function removeImg(i) {
    setImages(prev => { URL.revokeObjectURL(prev[i].url); return prev.filter((_, j) => j !== i); });
  }

  async function run() {
    if (!apiKey)           return setError("⚙️ Configure a chave API nas configurações (ícone no canto superior direito).");
    if (!images.length)    return setError("📸 Adicione pelo menos 1 foto do seu quarto.");
    if (!style)            return setError("🎮 Escolha um estilo gamer antes de continuar.");

    setError(""); setLoading(true); setProgress(3); setPLabel("Preparando imagens…");

    try {
      const b64s      = await Promise.all(images.map(i => fileToBase64(i.file)));
      const mediaTypes = images.map(i => getMediaType(i.file));
      setProgress(12); setPLabel("Analisando ambiente com IA…");

      // ── Claude Vision: análise do quarto
      const analysisRaw = await claudeCall(
        apiKey,
        [{
          role: "user",
          content: [
            ...b64s.map((d, i) => ({
              type: "image",
              source: { type: "base64", media_type: mediaTypes[i], data: d },
            })),
            {
              type: "text",
              text: `Analise este quarto com máximo detalhe. Retorne SOMENTE JSON válido (sem markdown) com estes campos:
{
  "tamanho_estimado": "ex: 12m²",
  "pe_direito": "ex: 2.5m",
  "posicao_cama": "ex: parede norte, junto à janela",
  "tv_presente": true,
  "dimensao_tv": "ex: 43 pol",
  "moveis": ["cama","guarda-roupa","mesa"],
  "iluminacao": "ex: fluorescente fria, sem dimmer",
  "estilo_atual": "ex: simples, sem tema",
  "cores_predominantes": ["branco","bege"],
  "espacos_livres": "ex: 2m² ao lado da cama",
  "paredes": "ex: tinta branca, lisas",
  "janelas": "ex: 1 janela 1.2x1m, parede leste",
  "tomadas_visiveis": 3,
  "observacoes": "detalhes relevantes"
}`,
            },
          ],
        }],
        "Você é um arquiteto e especialista em design de interiores. Analise o ambiente com precisão. Responda APENAS JSON válido, sem nenhum texto extra.",
        1500,
      );
      setProgress(32); setPLabel("Criando projeto personalizado…");

      const analysis = extractJSON(analysisRaw) ?? {};

      // ── Claude: projeto + orçamento
      const styleInfo = STYLES.find(s => s.id === style);
      const designRaw = await claudeCall(
        apiKey,
        [{
          role: "user",
          content: `Você é o melhor designer de setups gamer do Brasil.

ANÁLISE DO QUARTO:
${JSON.stringify(analysis, null, 2)}

ESTILO ESCOLHIDO: ${styleInfo.label}

Crie um projeto COMPLETO. Responda SOMENTE JSON (sem markdown) exatamente assim:

{
  "titulo_projeto": "Nome criativo",
  "descricao_atual": "2 frases sobre o quarto atual",
  "visao_transformada": "3-4 frases épicas descrevendo o quarto transformado, como editorial de revista",
  "setup_ideal": "Descrição do setup perfeito para o espaço",
  "prompt_dalle": "Ultra-realistic 4K bedroom, ${styleInfo.label} gaming setup, RGB LED strips, gaming desk, dual monitors, gaming chair, ${styleInfo.accent} neon accent lighting, cinematic architecture photography, photorealistic 8K render, professional interior design",
  "dicas": ["dica prática 1","dica 2","dica 3","dica 4","dica 5"],
  "itens": {
    "barato": [
      {"categoria":"Iluminação","nome":"Fita LED RGB 5m","descricao":"Com controle Wi-Fi e app","marca":"Govee ou Tira LED","preco_min":80,"preco_max":150,"onde_comprar":"Shopee, Mercado Livre","link_busca":"https://shopee.com.br/search?keyword=fita+led+rgb+gaming","prioridade":1}
    ],
    "intermediario": [],
    "premium": []
  },
  "total_estimado": {"barato":0,"intermediario":0,"premium":0},
  "fases": ["Fase 1 – Semana 1-2: itens essenciais de iluminação","Fase 2 – Semana 3-4: móveis principais","Fase 3 – Mês 2: acabamentos e periféricos"]
}

OBRIGATÓRIO:
- Mínimo 7 itens por tier (barato, intermediario, premium)
- Inclua: LED strips, mesa gamer, cadeira, monitor(s), teclado, mouse, mousepad XL, headset, suporte monitor, tapete, decoração temática
- Preços REAIS do mercado brasileiro 2024-2025
- total_estimado = soma dos preços médios de cada tier`,
        }],
        "Você é um designer gamer especialista em setups brasileiros. Responda APENAS JSON válido e completo. Zero texto fora do JSON.",
        4000,
      );
      setProgress(62); setPLabel("Gerando visualização 4K…");

      const design = extractJSON(designRaw) ?? {};

      // ── DALL-E 3: imagem
      let imageUrl = null;
      const dallePrompt = design.prompt_dalle ||
        `Ultra-realistic 4K bedroom interior, ${styleInfo.label} gaming setup, RGB LED ambient lighting, modern gaming desk with dual monitors, ergonomic gaming chair, ${styleInfo.accent} neon accent lights, cinematic lighting, architectural photography, photorealistic 8K render`;
      try { imageUrl = await dalleCall(apiKey, dallePrompt); }
      catch (e) { console.warn("DALL-E:", e.message); }

      setProgress(90); setPLabel("Finalizando orçamento…");

      // Garantir totais
      if (design.itens && (!design.total_estimado?.barato)) {
        const sum = tier =>
          (design.itens[tier] || []).reduce((a, it) =>
            a + ((Number(it.preco_min || 0) + Number(it.preco_max || 0)) / 2), 0);
        design.total_estimado = {
          barato:        Math.round(sum("barato")),
          intermediario: Math.round(sum("intermediario")),
          premium:       Math.round(sum("premium")),
        };
      }

      setProgress(100); setPLabel("🎉 Pronto!");
      await new Promise(r => setTimeout(r, 500));

      onResult({ analysis, design, imageUrl, styleInfo, originalImages: images.map(i => i.url) });

    } catch (err) {
      setError(`❌ ${err.message}`);
    } finally {
      setLoading(false);
    }
  }

  const allGood = images.length > 0 && !!style && !!apiKey;

  return (
    <div style={{ maxWidth: 860, margin: "0 auto", padding: "32px 16px 80px", position: "relative", zIndex: 1 }}>
      <GlowOrb x="80%" y="5%" color="#ff00ff" size={350} />

      <div style={{ textAlign: "center", marginBottom: 44 }}>
        <Badge color="#ff00ff">3 passos simples</Badge>
        <h2 style={{ fontSize: "clamp(22px,4vw,40px)", fontWeight: 900, margin: "16px 0 8px" }}>
          Configure sua Transformação
        </h2>
        <p style={{ color: "#444", fontSize: 15 }}>Siga os passos e a IA faz o resto</p>
      </div>

      {/* ── STEP 1 ─── */}
      <SHeader num="01" icon="📸" title="Fotos do seu Quarto"
        desc={`Envie até ${MAX_IMAGES} fotos de ângulos diferentes`} />
      <Card style={{ padding: 20, marginBottom: 24 }}>
        <div className={`rv-drop${dragOver ? " rv-drop-on" : ""}`}
          onDragOver={e => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={e => { e.preventDefault(); setDragOver(false); addFiles(e.dataTransfer.files); }}
          onClick={() => images.length < MAX_IMAGES && fileRef.current.click()}
          style={{ cursor: images.length >= MAX_IMAGES ? "default" : "pointer" }}>
          <input ref={fileRef} type="file" multiple accept="image/*"
            style={{ display: "none" }} onChange={e => addFiles(e.target.files)} />

          {images.length === 0 ? (
            <div style={{ textAlign: "center", padding: "28px 0" }}>
              <div style={{ fontSize: 48, marginBottom: 10 }}>📁</div>
              <p style={{ color: "#00c3ff", fontWeight: 700, fontSize: 14, marginBottom: 4 }}>
                Arraste fotos aqui ou clique para selecionar
              </p>
              <p style={{ color: "#333", fontSize: 12 }}>JPG · PNG · WEBP · até {MAX_IMAGES} fotos</p>
            </div>
          ) : (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
              {images.map((img, i) => (
                <div key={i} style={{ position: "relative", width: 86, height: 86,
                  borderRadius: 10, overflow: "hidden", border: "1px solid #00c3ff22" }}>
                  <img src={img.url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  <button onClick={e => { e.stopPropagation(); removeImg(i); }}
                    style={{ position: "absolute", top: 4, right: 4, width: 20, height: 20,
                      background: "rgba(255,68,68,.9)", border: "none", borderRadius: "50%",
                      color: "#fff", fontSize: 11, cursor: "pointer",
                      display: "flex", alignItems: "center", justifyContent: "center" }}>✕</button>
                  <div style={{ position: "absolute", bottom: 0, left: 0, right: 0,
                    fontSize: 9, color: "#fff", background: "linear-gradient(0,rgba(0,0,0,.7),transparent)",
                    padding: "3px 5px", fontWeight: 700 }}>#{i + 1}</div>
                </div>
              ))}
              {images.length < MAX_IMAGES && (
                <div onClick={() => fileRef.current.click()}
                  style={{ width: 86, height: 86, border: "2px dashed #00c3ff22",
                    borderRadius: 10, display: "flex", flexDirection: "column",
                    alignItems: "center", justifyContent: "center",
                    cursor: "pointer", color: "#00c3ff33", fontSize: 10, gap: 3 }}>
                  <span style={{ fontSize: 22 }}>+</span>Adicionar
                </div>
              )}
            </div>
          )}
        </div>
        {images.length > 0 && (
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 10,
            fontSize: 12, color: "#444" }}>
            <span>{images.length}/{MAX_IMAGES} fotos</span>
            <button onClick={() => { images.forEach(i => URL.revokeObjectURL(i.url)); setImages([]); }}
              style={{ background: "none", border: "1px solid #ff444430", borderRadius: 6,
                padding: "3px 10px", color: "#ff6666", cursor: "pointer", fontSize: 11, fontFamily: "inherit" }}>
              Limpar
            </button>
          </div>
        )}
      </Card>

      {/* ── STEP 2 ─── */}
      <SHeader num="02" icon="🎮" title="Escolha o Estilo" desc="Selecione a identidade visual do seu setup" />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(96px,1fr))", gap: 10, marginBottom: 24 }}>
        {STYLES.map(s => {
          const sel = style === s.id;
          return (
            <div key={s.id} onClick={() => setStyle(s.id)}
              style={{ background: sel ? `${s.accent}1a` : "#0b0b1e",
                border: `2px solid ${sel ? s.accent : "#14142a"}`,
                borderRadius: 14, padding: "16px 8px", textAlign: "center",
                cursor: "pointer", transition: "all .2s",
                boxShadow: sel ? `0 0 28px ${s.accent}30` : "none", position: "relative" }}>
              {sel && (
                <div style={{ position: "absolute", top: 6, right: 7, width: 18, height: 18,
                  background: s.accent, borderRadius: "50%",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: 10, color: "#000", fontWeight: 900 }}>✓</div>
              )}
              <div style={{ fontSize: 28, marginBottom: 8 }}>{s.emoji}</div>
              <div style={{ fontSize: 11, fontWeight: 700, color: sel ? s.accent : "#444", lineHeight: 1.3 }}>
                {s.label}
              </div>
            </div>
          );
        })}
      </div>
      {activeStyle && (
        <div style={{ marginBottom: 24, padding: "10px 16px",
          background: `${activeStyle.accent}12`, border: `1px solid ${activeStyle.accent}30`,
          borderRadius: 10, fontSize: 13, color: activeStyle.accent, fontWeight: 600 }}>
          ✨ Estilo selecionado: <strong>{activeStyle.label}</strong>
        </div>
      )}

      {/* ── STEP 3 ─── */}
      <SHeader num="03" icon="🚀" title="Transformar" desc="A IA analisa, projeta e gera tudo automaticamente" />
      <Card style={{ padding: "28px 28px" }}>
        {error && (
          <div style={{ display: "flex", gap: 10, marginBottom: 20,
            background: "#ff000010", border: "1px solid #ff444430",
            borderRadius: 12, padding: "14px 16px", color: "#ff7777", fontSize: 14, lineHeight: 1.5 }}>
            <span style={{ flexShrink: 0, fontSize: 18 }}>⚠️</span>{error}
          </div>
        )}

        {loading ? (
          <div style={{ textAlign: "center", padding: "8px 0 20px" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 24, marginBottom: 24 }}>
              <div style={{ position: "relative" }}>
                <ProgressRing value={progress} size={88} />
                <div style={{ position: "absolute", inset: 0, display: "flex",
                  alignItems: "center", justifyContent: "center",
                  fontSize: 16, fontWeight: 900, color: "#00c3ff" }}>{progress}%</div>
              </div>
              <div style={{ textAlign: "left" }}>
                <div style={{ fontSize: 24, fontWeight: 900, color: "#fff" }}>{progress}%</div>
                <div style={{ fontSize: 12, color: "#444", marginTop: 2 }}>Processando…</div>
              </div>
            </div>
            <div style={{ background: "#080820", borderRadius: 4, height: 4, overflow: "hidden", marginBottom: 14 }}>
              <div style={{ height: "100%", width: `${progress}%`,
                background: "linear-gradient(90deg,#00c3ff,#ff00ff)", borderRadius: 4,
                transition: "width .5s ease" }} />
            </div>
            <div style={{ fontSize: 14, color: "#00c3ff", fontWeight: 600, marginBottom: 16 }}>{pLabel}</div>
            <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
              {[
                { pct: 12, l: "Imagens" }, { pct: 32, l: "Análise IA" },
                { pct: 62, l: "Projeto" }, { pct: 90, l: "Imagem 4K" }, { pct: 100, l: "Orçamento" },
              ].map(s => (
                <div key={s.l} style={{ display: "flex", alignItems: "center", gap: 5,
                  fontSize: 11, color: progress >= s.pct ? "#00c3ff" : "#2a2a44", transition: "color .3s" }}>
                  <span style={{ fontSize: 9 }}>{progress >= s.pct ? "●" : "○"}</span>{s.l}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div style={{ display: "flex", gap: 8, marginBottom: 22, flexWrap: "wrap" }}>
              {[
                { ok: images.length > 0, label: `${images.length || 0} foto${images.length !== 1 ? "s" : ""}` },
                { ok: !!style, label: style ? `${activeStyle?.label}` : "Sem estilo" },
                { ok: !!apiKey, label: apiKey ? "API ativa" : "Sem API" },
              ].map(c => (
                <div key={c.label} style={{ display: "flex", alignItems: "center", gap: 7,
                  fontSize: 12, color: c.ok ? "#39ff14" : "#333",
                  background: c.ok ? "#39ff1410" : "#ffffff05",
                  border: `1px solid ${c.ok ? "#39ff1428" : "#ffffff08"}`,
                  borderRadius: 8, padding: "6px 12px", fontWeight: 600 }}>
                  <span style={{ fontSize: 10 }}>{c.ok ? "✓" : "○"}</span>{c.label}
                </div>
              ))}
            </div>
            <button onClick={run} className="rv-transform" disabled={!allGood}>
              ✨ Transformar Meu Quarto Agora
            </button>
            <p style={{ textAlign: "center", color: "#2a2a44", fontSize: 12, marginTop: 10 }}>
              O processo leva de 30s a 2min dependendo da conexão
            </p>
          </>
        )}
      </Card>
    </div>
  );
}

function SHeader({ num, icon, title, desc }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-start", gap: 12, marginBottom: 14 }}>
      <div style={{ flexShrink: 0, background: "linear-gradient(135deg,#00c3ff,#ff00ff)",
        borderRadius: 9, padding: "5px 11px", fontSize: 11, fontWeight: 900,
        color: "#fff", letterSpacing: 1 }}>{num}</div>
      <div>
        <div style={{ fontSize: 16, fontWeight: 800, color: "#fff" }}>{icon} {title}</div>
        <div style={{ fontSize: 12, color: "#444", marginTop: 2 }}>{desc}</div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// RESULT PAGE
// ─────────────────────────────────────────────────────────────────────────────
function ResultPage({ result, onReset }) {
  const [tier, setTier] = useState("barato");
  const { analysis, design, imageUrl, styleInfo, originalImages } = result;

  const tierData = useMemo(() => TIERS.map(t => ({
    ...t,
    items: (design?.itens?.[t.key] || []).sort((a, b) => (a.prioridade || 9) - (b.prioridade || 9)),
    total: design?.total_estimado?.[t.key] || 0,
  })), [design]);

  const activeTier = tierData.find(t => t.key === tier);

  return (
    <div style={{ maxWidth: 900, margin: "0 auto", padding: "32px 16px 80px", position: "relative", zIndex: 1 }}>
      <GlowOrb x="15%" y="8%" color="#00c3ff" size={400} />
      <GlowOrb x="88%" y="35%" color="#ff00ff" size={300} />

      {/* Header */}
      <div style={{ textAlign: "center", marginBottom: 44 }}>
        <Badge color="#39ff14">✅ Transformação concluída</Badge>
        <h2 style={{ fontSize: "clamp(22px,4vw,42px)", fontWeight: 900, margin: "16px 0 8px" }}>
          {design?.titulo_projeto || `Seu Setup ${styleInfo?.label}`}
        </h2>
        {design?.descricao_atual && (
          <p style={{ color: "#444", maxWidth: 520, margin: "0 auto", fontSize: 14, lineHeight: 1.7 }}>
            {design.descricao_atual}
          </p>
        )}
      </div>

      {/* ── BEFORE/AFTER ─────────────────────────────────────── */}
      <Card style={{ padding: 24, marginBottom: 20 }} glow accent={styleInfo?.accent || "#00c3ff"}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <div style={{ fontSize: 16, fontWeight: 800 }}>📸 Antes & Depois</div>
          {imageUrl && (
            <a href={imageUrl} download="roomvision-4k.jpg" target="_blank" rel="noreferrer"
              style={{ display: "flex", alignItems: "center", gap: 6,
                background: "linear-gradient(135deg,#0066ff,#00c3ff)",
                borderRadius: 10, padding: "9px 16px", color: "#fff",
                fontWeight: 700, fontSize: 13, textDecoration: "none" }}>
              ⬇ Baixar 4K
            </a>
          )}
        </div>

        {imageUrl && originalImages?.[0]
          ? <BASlider beforeSrc={originalImages[0]} afterSrc={imageUrl} />
          : imageUrl
            ? <img src={imageUrl} alt="Resultado" style={{ width: "100%", borderRadius: 14,
                maxHeight: 480, objectFit: "cover", display: "block" }} />
            : (
              <div>
                <div style={{ background: "#ff000010", border: "1px solid #ff444428",
                  borderRadius: 10, padding: "14px 18px", marginBottom: 14,
                  fontSize: 13, color: "#ff7777" }}>
                  ⚠️ Imagem 4K não gerada — verifique se sua chave OpenAI tem acesso ao DALL-E 3.
                  O projeto e orçamento foram gerados com sucesso!
                </div>
                {originalImages?.length > 0 && (
                  <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                    {originalImages.slice(0, 4).map((u, i) => (
                      <img key={i} src={u} alt="" style={{ width: 130, height: 96,
                        objectFit: "cover", borderRadius: 8, border: "1px solid #1a1a33" }} />
                    ))}
                  </div>
                )}
              </div>
            )}
      </Card>

      {/* ── ANALYSIS ─────────────────────────────────────────── */}
      {Object.keys(analysis || {}).length > 0 && (
        <Card style={{ padding: 24, marginBottom: 20 }}>
          <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 16 }}>🔍 Análise do Ambiente</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(165px,1fr))", gap: 10 }}>
            {Object.entries(analysis).map(([k, v]) => {
              const str = Array.isArray(v) ? v.join(", ") : String(v ?? "");
              if (!str || str === "false" || str === "null" || str === "0") return null;
              return (
                <div key={k} style={{ background: "#080818", border: "1px solid #0f0f28",
                  borderRadius: 10, padding: "12px 14px" }}>
                  <div style={{ fontSize: 9, color: "#00c3ff", fontWeight: 700,
                    letterSpacing: 1.5, textTransform: "uppercase", marginBottom: 4 }}>
                    {k.replace(/_/g, " ")}
                  </div>
                  <div style={{ fontSize: 13, color: "#bbb", lineHeight: 1.4 }}>{str}</div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* ── VISION ───────────────────────────────────────────── */}
      {design?.visao_transformada && (
        <Card style={{ padding: 24, marginBottom: 20 }} glow accent={styleInfo?.accent || "#00c3ff"}>
          <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 14 }}>🎨 A Visão do Projeto</div>
          <p style={{ color: "#b0b0d8", lineHeight: 1.85, fontSize: 15, fontStyle: "italic", borderLeft: `3px solid ${styleInfo?.accent || "#00c3ff"}`, paddingLeft: 16 }}>
            "{design.visao_transformada}"
          </p>
          {design.setup_ideal && (
            <div style={{ marginTop: 16, padding: "14px 16px",
              background: `${styleInfo?.accent || "#00c3ff"}0e`,
              border: `1px solid ${styleInfo?.accent || "#00c3ff"}28`, borderRadius: 12 }}>
              <div style={{ fontSize: 10, color: styleInfo?.accent || "#00c3ff", fontWeight: 700,
                letterSpacing: 2, marginBottom: 8 }}>SETUP IDEAL PARA O ESPAÇO</div>
              <p style={{ color: "#888", fontSize: 13, lineHeight: 1.65 }}>{design.setup_ideal}</p>
            </div>
          )}
        </Card>
      )}

      {/* ── BUDGET ───────────────────────────────────────────── */}
      <Card style={{ padding: 24, marginBottom: 20 }}>
        <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 20 }}>💰 Dashboard de Orçamento</div>

        {/* Total cards */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 12, marginBottom: 22 }}>
          {tierData.map(t => (
            <div key={t.key} onClick={() => setTier(t.key)}
              style={{ background: tier === t.key ? `${t.color}14` : "#080818",
                border: `2px solid ${tier === t.key ? t.color : "#101028"}`,
                borderRadius: 14, padding: "16px 10px", textAlign: "center",
                cursor: "pointer", transition: "all .2s",
                boxShadow: tier === t.key ? `0 0 28px ${t.color}28` : "none" }}>
              <div style={{ fontSize: 20, marginBottom: 4 }}>{t.icon}</div>
              <div style={{ fontSize: "clamp(14px,2.5vw,20px)", fontWeight: 900, color: t.color, lineHeight: 1 }}>
                {fmtBRL(t.total)}
              </div>
              <div style={{ fontSize: 11, color: "#444", marginTop: 5 }}>{t.label}</div>
              <div style={{ fontSize: 10, color: "#2a2a44", marginTop: 2 }}>{t.desc}</div>
            </div>
          ))}
        </div>

        {/* Tier tabs */}
        <div style={{ display: "flex", gap: 8, marginBottom: 18,
          borderBottom: "1px solid #0f0f24", paddingBottom: 16 }}>
          {tierData.map(t => (
            <button key={t.key} onClick={() => setTier(t.key)}
              style={{ flex: 1, background: tier === t.key ? `${t.color}16` : "transparent",
                border: `1px solid ${tier === t.key ? t.color : "#101024"}`,
                borderRadius: 10, padding: "10px 6px", fontWeight: 700,
                color: tier === t.key ? t.color : "#333",
                cursor: "pointer", fontSize: 12, transition: "all .2s", fontFamily: "inherit" }}>
              {t.icon} {t.label}
            </button>
          ))}
        </div>

        {/* Items */}
        {activeTier && (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 14,
              fontSize: 12, color: "#333" }}>
              <span>{activeTier.items.length} itens</span>
              <span style={{ color: activeTier.color, fontWeight: 700 }}>
                Total estimado: {fmtBRL(activeTier.total)}
              </span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {activeTier.items.map((it, i) => (
                <div key={i}
                  style={{ display: "flex", gap: 14, alignItems: "flex-start",
                    background: "#06060f", border: "1px solid #0f0f24",
                    borderRadius: 12, padding: "14px 16px", transition: "border-color .2s" }}
                  className="rv-item">
                  <div style={{ flexShrink: 0, width: 30, height: 30,
                    background: `${activeTier.color}18`, border: `1px solid ${activeTier.color}28`,
                    borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center",
                    fontSize: 11, fontWeight: 900, color: activeTier.color }}>{i + 1}</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, color: "#e8e8ff", fontSize: 14, marginBottom: 2, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
                      {it.nome}
                      {it.categoria && (
                        <span style={{ fontSize: 10, background: "#ffffff07",
                          border: "1px solid #ffffff0f", borderRadius: 4,
                          padding: "1px 6px", color: "#444", fontWeight: 600 }}>{it.categoria}</span>
                      )}
                    </div>
                    {it.descricao && (
                      <div style={{ fontSize: 12, color: "#3a3a5a", marginBottom: 3, lineHeight: 1.5 }}>{it.descricao}</div>
                    )}
                    {it.marca && (
                      <div style={{ fontSize: 11, color: "#2e2e4a" }}>🏷️ {it.marca}</div>
                    )}
                    <div style={{ fontSize: 11, color: "#252540", marginTop: 2 }}>📦 {it.onde_comprar}</div>
                  </div>
                  <div style={{ textAlign: "right", flexShrink: 0, minWidth: 100 }}>
                    <div style={{ color: activeTier.color, fontWeight: 900, fontSize: 15 }}>
                      {fmtBRL(it.preco_min)}
                    </div>
                    <div style={{ color: "#252540", fontSize: 11, marginTop: 1 }}>
                      até {fmtBRL(it.preco_max)}
                    </div>
                    {it.link_busca && (
                      <a href={it.link_busca} target="_blank" rel="noreferrer"
                        style={{ display: "inline-block", marginTop: 6,
                          fontSize: 11, color: "#00c3ff", textDecoration: "none" }}>
                        🔗 Buscar →
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </Card>

      {/* ── FASES ────────────────────────────────────────────── */}
      {design?.fases?.length > 0 && (
        <Card style={{ padding: 24, marginBottom: 20 }}>
          <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 16 }}>📅 Cronograma de Implementação</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {design.fases.map((fase, i) => (
              <div key={i} style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
                <div style={{ flexShrink: 0, width: 28, height: 28,
                  background: "linear-gradient(135deg,#00c3ff,#ff00ff)",
                  borderRadius: 8, display: "flex", alignItems: "center",
                  justifyContent: "center", fontSize: 12, fontWeight: 900, color: "#fff" }}>{i + 1}</div>
                <div style={{ fontSize: 13, color: "#888", lineHeight: 1.6, paddingTop: 4 }}>{fase}</div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* ── DICAS ────────────────────────────────────────────── */}
      {design?.dicas?.length > 0 && (
        <Card style={{ padding: 24, marginBottom: 36 }}>
          <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 16 }}>💡 Dicas do Designer IA</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {design.dicas.map((d, i) => (
              <div key={i} style={{ display: "flex", gap: 10, fontSize: 14, color: "#888", lineHeight: 1.65 }}>
                <span style={{ color: "#ff00ff", flexShrink: 0, fontWeight: 900, marginTop: 1 }}>→</span>{d}
              </div>
            ))}
          </div>
        </Card>
      )}

      <div style={{ textAlign: "center" }}>
        <button onClick={onReset} className="rv-transform">🔄 Nova Transformação</button>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// ROOT
// ─────────────────────────────────────────────────────────────────────────────
export default function RoomVisionAI() {
  const [page, setPage]   = useState("home");
  const [apiKey, setKey]  = useState("");
  const [result, setResult] = useState(null);
  const [settings, setSettings] = useState(false);

  useEffect(() => { loadApiKey().then(setKey); }, []);

  return (
    <div style={{ minHeight: "100vh", background: "#050510",
      fontFamily: "'Rajdhani','Orbitron',system-ui,sans-serif",
      color: "#fff", overflowX: "hidden" }}>
      <style>{CSS}</style>

      {settings && (
        <SettingsModal
          onClose={() => setSettings(false)}
          onSaved={k => { setKey(k); setSettings(false); }}
        />
      )}

      {/* NAV */}
      <nav style={{ position: "sticky", top: 0, zIndex: 500,
        display: "flex", justifyContent: "space-between", alignItems: "center",
        padding: "0 20px", height: 58,
        background: "rgba(5,5,16,.95)", backdropFilter: "blur(24px)",
        borderBottom: "1px solid #ffffff07" }}>

        <button onClick={() => setPage("home")}
          style={{ background: "none", border: "none", cursor: "pointer",
            fontSize: 20, fontWeight: 900, letterSpacing: 0.3, padding: 0, fontFamily: "inherit" }}>
          <span style={{ color: "#00c3ff" }}>Room</span>
          <span style={{ color: "#fff" }}>Vision</span>
          <span className="rv-gradient-text"> AI</span>
        </button>

        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {page !== "home" && (
            <button onClick={() => setPage("home")}
              style={{ background: "#ffffff07", border: "1px solid #ffffff0c",
                borderRadius: 9, padding: "6px 14px", color: "#888",
                cursor: "pointer", fontSize: 13, fontWeight: 600, fontFamily: "inherit" }}>
              ← Home
            </button>
          )}
          {page === "result" && (
            <button onClick={() => { setResult(null); setPage("app"); }}
              style={{ background: "#00c3ff12", border: "1px solid #00c3ff28",
                borderRadius: 9, padding: "6px 14px", color: "#00c3ff",
                cursor: "pointer", fontSize: 13, fontWeight: 600, fontFamily: "inherit" }}>
              + Nova
            </button>
          )}

          {/* API status dot */}
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "#2a2a44" }}>
            <div style={{ width: 7, height: 7, borderRadius: "50%",
              background: apiKey ? "#39ff14" : "#ff4444",
              boxShadow: `0 0 8px ${apiKey ? "#39ff14" : "#ff4444"}80` }} />
            {apiKey ? "API" : "Sem API"}
          </div>

          <button onClick={() => setSettings(true)} title="Configurações / Admin"
            style={{ background: "#ffffff07", border: "1px solid #ffffff0c",
              borderRadius: 10, width: 38, height: 38, fontSize: 16,
              cursor: "pointer", display: "flex", alignItems: "center",
              justifyContent: "center", color: "#666", transition: "all .2s" }}
            className="rv-settings-btn">⚙️</button>
        </div>
      </nav>

      {/* PAGES */}
      {page === "home"   && <HomePage onStart={() => setPage("app")} />}
      {page === "app"    && <AppPage onResult={r => { setResult(r); setPage("result"); }} apiKey={apiKey} />}
      {page === "result" && result && <ResultPage result={result} onReset={() => { setResult(null); setPage("app"); }} />}

      {/* FOOTER */}
      <footer style={{ textAlign: "center", padding: "24px 16px",
        borderTop: "1px solid #0a0a18", fontSize: 12, color: "#1a1a30" }}>
        RoomVision AI · Powered by{" "}
        <span style={{ color: "#00c3ff88" }}>Claude Sonnet</span> +{" "}
        <span style={{ color: "#ff00ff88" }}>DALL-E 3</span> ·{" "}
        <span style={{ color: "#39ff1488" }}>Feito no Brasil 🇧🇷</span>
      </footer>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// INPUT STYLE CONSTANTS
// ─────────────────────────────────────────────────────────────────────────────
const INP = {
  label: { display: "block", fontSize: 10, color: "#444", fontWeight: 700,
    letterSpacing: 1.5, textTransform: "uppercase", marginBottom: 8 },
  field: { width: "100%", background: "#06060f", border: "1px solid #0f0f28",
    borderRadius: 10, padding: "13px 16px", color: "#fff", fontSize: 14,
    outline: "none", boxSizing: "border-box", transition: "border-color .2s",
    fontFamily: "inherit" },
};

// ─────────────────────────────────────────────────────────────────────────────
// GLOBAL CSS
// ─────────────────────────────────────────────────────────────────────────────
const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Rajdhani:wght@400;500;600;700&family=Orbitron:wght@400;700;900&display=swap');
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
html{scroll-behavior:smooth}
body{background:#050510;color:#fff}

::-webkit-scrollbar{width:5px;height:5px}
::-webkit-scrollbar-track{background:#050510}
::-webkit-scrollbar-thumb{background:linear-gradient(#00c3ff,#ff00ff);border-radius:3px}

.rv-gradient-text{
  background:linear-gradient(135deg,#00c3ff 0%,#ff00ff 55%,#ffd700 100%);
  -webkit-background-clip:text;
  -webkit-text-fill-color:transparent;
  background-clip:text;
}

/* CTA button */
.rv-cta{
  display:inline-flex;align-items:center;gap:10px;
  background:linear-gradient(135deg,#00c3ff,#ff00ff);
  border:none;border-radius:16px;padding:18px 44px;
  color:#fff;font-weight:900;font-size:18px;cursor:pointer;
  font-family:inherit;
  box-shadow:0 0 40px #00c3ff30,0 0 80px #ff00ff18;
  animation:rv-glow 3s ease-in-out infinite;
  transition:transform .15s;
}
.rv-cta:hover{transform:translateY(-2px) scale(1.02)}
.rv-cta:active{transform:scale(.98)}

@keyframes rv-glow{
  0%,100%{box-shadow:0 0 40px #00c3ff30,0 0 80px #ff00ff14}
  50%{box-shadow:0 0 70px #00c3ff55,0 0 140px #ff00ff33}
}

/* Transform button */
.rv-transform{
  display:inline-flex;align-items:center;justify-content:center;gap:10px;
  background:linear-gradient(135deg,#00c3ff,#ff00ff);
  border:none;border-radius:14px;padding:18px 36px;
  color:#fff;font-weight:900;font-size:18px;cursor:pointer;
  width:100%;font-family:inherit;
  transition:opacity .2s,transform .15s;
}
.rv-transform:hover:not(:disabled){transform:translateY(-1px);opacity:.88}
.rv-transform:active:not(:disabled){transform:translateY(0)}
.rv-transform:disabled{opacity:.28;cursor:not-allowed}

/* Dropzone */
.rv-drop{
  border:2px dashed #00c3ff28;border-radius:14px;
  padding:16px;min-height:120px;
  display:flex;align-items:center;justify-content:center;
  transition:all .25s;
}
.rv-drop:hover,.rv-drop-on{border-color:#00c3ff66;background:#00c3ff07}

/* Feature card */
.rv-feat-card:hover{transform:translateY(-3px)}

/* Item card */
.rv-item:hover{border-color:#00c3ff20!important}

/* Settings button */
.rv-settings-btn:hover{background:#ffffff12!important;color:#ccc!important}

/* Spinner */
@keyframes rv-spin{to{transform:rotate(360deg)}}

/* Input focus */
input:focus{border-color:#00c3ff44!important;box-shadow:0 0 0 2px #00c3ff14}
`;
