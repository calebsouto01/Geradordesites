"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLoja } from "@/lib/loja/useLoja";
import { brl, deCentavos, mensagemErro, paraCentavos, pode } from "@/lib/loja/types";

const Mapa = dynamic(() => import("@/components/MapaOrigem"), { ssr: false, loading: () => <p className="mut">Carregando mapa…</p> });

type Regra = { id: number; nome: string; tipo: "estado" | "cidade" | "bairro" | "distancia"; uf: string | null; cidade: string | null; bairro: string | null; distancia_max_km: number | null; centro_lat: number | null; centro_lng: number | null; frete_centavos: number; frete_gratis_acima_centavos: number | null; desconto_percent: number; prazo_dias: number | null; ativo: boolean };
const TIPOS_UI = { distancia: "Raio a partir do alfinete", area: "Área predefinida (estado, cidade ou bairro)" } as const;
const UFS = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];
const vazio = { id: 0, nome: "", tipo: "area" as "area" | "distancia", uf: "SP", cidade: "", bairro: "", km: "50", centro: "fabrica" as "fabrica" | "proprio", cLat: "", cLng: "", frete: "", gratis: "", desconto: "", prazo: "", ativo: true };
type Form = typeof vazio;

const descreve = (r: Regra) => r.tipo === "estado" ? r.uf : r.tipo === "cidade" ? `${r.cidade}/${r.uf}` : r.tipo === "bairro" ? `${r.bairro}, ${r.cidade}/${r.uf}` : `até ${r.distancia_max_km} km ${r.centro_lat != null ? "do alfinete da regra" : "da fábrica"}`;

export default function Frete() {
  const { supabase, donoId, papel, pronto, erro } = useLoja();
  const admin = pode.equipe(papel);
  const [regras, setRegras] = useState<Regra[]>([]);
  const [origem, setOrigem] = useState<{ lat: number; lng: number; rotulo: string } | null>(null);
  const [temLoja, setTemLoja] = useState(true);
  const [slug, setSlug] = useState("");
  const [form, setForm] = useState<Form>(vazio);
  const [editando, setEditando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busca, setBusca] = useState("");
  const [busy, setBusy] = useState(false);
  const [painel, setPainel] = useState<"endereco" | "manual" | null>(null);
  const [manual, setManual] = useState({ lat: "", lng: "" });
  const [modo, setModo] = useState<"fabrica" | "regra">("fabrica");
  const mapaRef = useRef<HTMLElement>(null);
  const [pino, setPino] = useState<{ lat: number; lng: number } | null>(null);
  const [sim, setSim] = useState({ cep: "", qtd: "1" });
  const [simRes, setSimRes] = useState("");

  const carregar = useCallback(async () => {
    const [r, c] = await Promise.all([
      supabase.from("loja_frete_regras").select("id, nome, tipo, uf, cidade, bairro, distancia_max_km, centro_lat, centro_lng, frete_centavos, frete_gratis_acima_centavos, desconto_percent, prazo_dias, ativo").order("tipo").order("nome"),
      supabase.from("loja_config").select("slug, origem_lat, origem_lng, origem_rotulo").maybeSingle(),
    ]);
    if (r.error || c.error) setMsg({ ok: false, text: "Não foi possível carregar os dados. Atualize a página." });
    setRegras((r.data as Regra[]) ?? []);
    setTemLoja(!!c.data);
    setSlug(c.data?.slug ?? "");
    setOrigem(c.data?.origem_lat != null && c.data?.origem_lng != null ? { lat: c.data.origem_lat, lng: c.data.origem_lng, rotulo: c.data.origem_rotulo ?? "" } : null);
  }, [supabase]);
  useEffect(() => { if (pronto) carregar(); }, [pronto, carregar]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => { setForm((f) => ({ ...f, [k]: v })); setMsg(null); };

  async function confirmarPino() {
    if (!pino) return;
    await salvarOrigem(pino.lat, pino.lng, busca.trim() || "Local marcado no mapa");
    setPino(null);
  }

  function inserirManual(e: React.FormEvent) {
    e.preventDefault();
    const lat = Number(manual.lat.trim().replace(",", ".")), lng = Number(manual.lng.trim().replace(",", "."));
    if (!manual.lat.trim() || !manual.lng.trim() || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180)
      return setMsg({ ok: false, text: "Coordenadas inválidas. A latitude vai de -90 a 90 e a longitude de -180 a 180." });
    setPino({ lat, lng });
    setMsg({ ok: true, text: "Alfinete colocado. Arraste-o para ajustar e confirme." });
  }

  function minhaLocalizacao() {
    if (!navigator.geolocation) return setMsg({ ok: false, text: "Seu navegador não permite obter a localização." });
    navigator.geolocation.getCurrentPosition((p) => { setPino({ lat: p.coords.latitude, lng: p.coords.longitude }); setMsg(null); }, () => setMsg({ ok: false, text: "Não foi possível obter sua localização. Clique no mapa para colocar o alfinete." }), { timeout: 8000 });
  }

  async function salvarOrigem(lat: number, lng: number, rotulo: string) {
    if (!admin || !temLoja) return;
    const { error } = await supabase.from("loja_config").update({ origem_lat: Number(lat.toFixed(6)), origem_lng: Number(lng.toFixed(6)), origem_rotulo: rotulo.slice(0, 200) || null }).eq("dono_id", donoId!);
    if (error) return setMsg({ ok: false, text: mensagemErro(error.message) });
    setOrigem({ lat, lng, rotulo });
    setMsg({ ok: true, text: "Local da fábrica salvo." });
  }

  async function buscarEndereco(e: React.FormEvent) {
    e.preventDefault();
    if (!busca.trim()) return;
    setMsg(null);
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&q=${encodeURIComponent(busca)}`).then((x) => x.json()).catch(() => null);
    if (!r?.length) return setMsg({ ok: false, text: "Endereço não encontrado. Tente com cidade e estado, ou clique no mapa." });
    setPino({ lat: parseFloat(r[0].lat), lng: parseFloat(r[0].lon) });
    setMsg({ ok: true, text: "Alfinete colocado. Arraste-o para o ponto exato e confirme." });
  }

  function editar(r: Regra) {
    setForm({ id: r.id, nome: r.nome, tipo: r.tipo === "distancia" ? "distancia" as const : "area" as const, uf: r.uf ?? "SP", cidade: r.cidade ?? "", bairro: r.bairro ?? "", km: r.distancia_max_km?.toString() ?? "50", centro: r.centro_lat != null ? "proprio" as const : "fabrica" as const, cLat: r.centro_lat?.toString() ?? "", cLng: r.centro_lng?.toString() ?? "", frete: deCentavos(r.frete_centavos), gratis: deCentavos(r.frete_gratis_acima_centavos), desconto: r.desconto_percent ? String(r.desconto_percent) : "", prazo: r.prazo_dias?.toString() ?? "", ativo: r.ativo });
    setEditando(true); setMsg(null);
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const frete = form.frete.trim() ? paraCentavos(form.frete) : 0;
    const gratis = form.gratis.trim() ? paraCentavos(form.gratis) : null;
    const desc = form.desconto.trim() ? Number(form.desconto.replace(",", ".")) : 0;
    const km = form.km.trim() ? Number(form.km.replace(",", ".")) : null;
    if (!form.nome.trim()) return setMsg({ ok: false, text: "Dê um nome à regra." });
    if (frete === null || (form.gratis.trim() && gratis === null)) return setMsg({ ok: false, text: "Confira os valores de frete." });
    if (!Number.isFinite(desc) || desc < 0 || desc > 100) return setMsg({ ok: false, text: "O desconto deve ficar entre 0 e 100%." });
    if (form.tipo === "distancia" && (!km || km <= 0)) return setMsg({ ok: false, text: "Informe a distância máxima em quilômetros." });
    if (form.tipo === "area" && form.bairro.trim() && !form.cidade.trim()) return setMsg({ ok: false, text: "Para limitar por bairro, informe também a cidade." });
    const cLat = Number(form.cLat.replace(",", ".")), cLng = Number(form.cLng.replace(",", "."));
    const centroOk = form.cLat.trim() !== "" && form.cLng.trim() !== "" && Number.isFinite(cLat) && Number.isFinite(cLng) && Math.abs(cLat) <= 90 && Math.abs(cLng) <= 180;
    if (form.tipo === "distancia" && form.centro === "proprio" && !centroOk) return setMsg({ ok: false, text: "Marque o alfinete da regra no mapa ou informe latitude e longitude válidas." });
    if (form.tipo === "distancia" && form.centro === "fabrica" && !origem) return setMsg({ ok: false, text: "Confirme primeiro o local da fábrica no mapa, ou use um alfinete próprio para esta regra." });
    // Área predefinida: só o estado = estado inteiro; com cidade = cidade; com cidade e bairro = bairro.
    const t: Regra["tipo"] = form.tipo === "distancia" ? "distancia" : form.bairro.trim() ? "bairro" : form.cidade.trim() ? "cidade" : "estado";
    const row = {
      nome: form.nome.trim(), tipo: t, uf: t === "distancia" ? null : form.uf, cidade: t === "cidade" || t === "bairro" ? form.cidade.trim() : null, bairro: t === "bairro" ? form.bairro.trim() : null,
      distancia_max_km: t === "distancia" ? km : null, centro_lat: t === "distancia" && form.centro === "proprio" ? cLat : null, centro_lng: t === "distancia" && form.centro === "proprio" ? cLng : null, frete_centavos: frete, frete_gratis_acima_centavos: gratis, desconto_percent: desc, prazo_dias: form.prazo.trim() ? Number(form.prazo) : null, ativo: form.ativo,
    };
    setBusy(true);
    const { error } = form.id ? await supabase.from("loja_frete_regras").update(row).eq("id", form.id) : await supabase.from("loja_frete_regras").insert({ ...row, dono_id: donoId });
    setBusy(false);
    if (error) return setMsg({ ok: false, text: mensagemErro(error.message) });
    setForm(vazio); setEditando(false); setModo("fabrica"); setMsg({ ok: true, text: "Regra salva." });
    carregar();
  }

  async function excluir(r: Regra) {
    if (!window.confirm(`Excluir a regra "${r.nome}"?`)) return;
    const { error } = await supabase.from("loja_frete_regras").delete().eq("id", r.id);
    if (error) return setMsg({ ok: false, text: mensagemErro(error.message) });
    carregar();
  }

  async function simular(e: React.FormEvent) {
    e.preventDefault();
    setSimRes("Calculando…");
    const prod = await supabase.from("loja_produtos").select("id").eq("ativo", true).limit(1).maybeSingle();
    if (!prod.data) return setSimRes("Cadastre um produto ativo para simular.");
    const res = await fetch("/api/loja/frete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug, cep: sim.cep, itens: [{ produto_id: prod.data.id, quantidade: Math.max(1, Number(sim.qtd) || 1) }] }) }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok || !j.cotacao) return setSimRes(j.error ?? "Não foi possível simular. A loja precisa estar no ar.");
    const c = j.cotacao, en = j.endereco;
    setSimRes(`${en.bairro ? en.bairro + ", " : ""}${en.cidade}/${en.uf}: regra "${c.regra}". Frete ${c.frete_centavos ? brl(c.frete_centavos) : "grátis"}${c.desconto_centavos ? `, desconto ${brl(c.desconto_centavos)}` : ""}${c.prazo_dias ? `, prazo ${c.prazo_dias} dias` : ""}${c.distancia_km != null ? `, a ${c.distancia_km} km da fábrica` : ""}. Total do teste: ${brl(c.total_centavos)}.`);
  }

  const raios = useMemo(() => regras.filter((r) => r.tipo === "distancia" && r.ativo && r.distancia_max_km).map((r) => ({ km: Number(r.distancia_max_km), nome: r.nome, lat: r.centro_lat, lng: r.centro_lng })), [regras]);
  // Alfinete da regra em edição: vem das coordenadas do formulário.
  const pinoRegra = useMemo(() => {
    if (form.tipo !== "distancia" || form.centro !== "proprio") return null;
    const la = Number(form.cLat.replace(",", ".")), ln = Number(form.cLng.replace(",", "."));
    return form.cLat.trim() && form.cLng.trim() && Number.isFinite(la) && Number.isFinite(ln) && Math.abs(la) <= 90 && Math.abs(ln) <= 180 ? { lat: la, lng: ln } : null;
  }, [form.tipo, form.centro, form.cLat, form.cLng]);
  const kmRegra = form.tipo === "distancia" ? Number(form.km.replace(",", ".")) || null : null;
  const marcarRegraNoMapa = () => { setForm((f) => ({ ...f, centro: "proprio" })); setModo("regra"); mapaRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }); };
  const passo = (d: number) => set("km", String(Math.max(1, Math.round(((Number(form.km.replace(",", ".")) || 0) + d) * 10) / 10)));

  return (
    <>
      <div className="pagehead">
        <h1>Frete e promoções por região</h1>
        <span className="mut">Defina quanto custa o frete (ou se é grátis) e se há desconto, conforme onde o cliente mora.</span>
      </div>
      {erro && <p className="err" role="alert">Não foi possível carregar sua loja. Atualize a página.</p>}
      {pronto && !temLoja && <p className="err">Antes, configure a loja na aba <b>Vitrine</b>.</p>}

      <section ref={mapaRef} className="panel" style={{ marginBottom: 16 }}>
        <h2 style={{ marginTop: 0 }}>1. Onde fica a fábrica</h2>
        <p className="mut">Use os botões sobre o mapa (🔎 buscar endereço, 📍 minha localização, ✏️ digitar coordenadas) ou clique direto no mapa. Arraste o alfinete até o ponto exato e confirme.</p>
        <Mapa origem={origem} raios={raios} pino={pino} pinoRegra={pinoRegra} kmRegra={kmRegra} modo={modo}
          onPino={(lat, lng) => { if (admin && temLoja) { setPino({ lat, lng }); setMsg(null); } }}
          onPinoRegra={(lat, lng) => { setForm((f) => ({ ...f, centro: "proprio", cLat: lat.toFixed(6), cLng: lng.toFixed(6) })); setModo("fabrica"); }}>
          {admin && temLoja && modo === "fabrica" && (
            <>
              <div className="maptools" role="toolbar" aria-label="Marcar o local da fábrica">
                <button type="button" className={`maptool${painel === "endereco" ? " ativo" : ""}`} title="Buscar por endereço" aria-label="Buscar por endereço" onClick={() => setPainel(painel === "endereco" ? null : "endereco")}>🔎</button>
                <button type="button" className="maptool" title="Usar minha localização" aria-label="Usar minha localização" onClick={minhaLocalizacao}>📍</button>
                <button type="button" className={`maptool${painel === "manual" ? " ativo" : ""}`} title="Inserir manualmente (latitude e longitude)" aria-label="Inserir manualmente" onClick={() => setPainel(painel === "manual" ? null : "manual")}>✏️</button>
              </div>
              {painel === "endereco" && (
                <form onSubmit={buscarEndereco} className="mappanel">
                  <h3>Buscar por endereço</h3>
                  <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Rua, número, cidade e estado" aria-label="Endereço" autoFocus />
                  <button type="submit">Buscar e colocar alfinete</button>
                </form>
              )}
              {painel === "manual" && (
                <form onSubmit={inserirManual} className="mappanel">
                  <h3>Inserir coordenadas</h3>
                  <input value={manual.lat} onChange={(e) => setManual({ ...manual, lat: e.target.value })} placeholder="Latitude (ex.: -22,9056)" inputMode="decimal" aria-label="Latitude" autoFocus />
                  <input value={manual.lng} onChange={(e) => setManual({ ...manual, lng: e.target.value })} placeholder="Longitude (ex.: -47,0608)" inputMode="decimal" aria-label="Longitude" />
                  <button type="submit">Colocar alfinete</button>
                </form>
              )}
            </>
          )}
          {modo === "regra" && (
            <div className="mapbanner" role="status">
              <span>Clique no mapa para marcar o centro do raio desta regra.</span>
              <button type="button" className="ghost sm" onClick={() => setModo("fabrica")}>Cancelar</button>
            </div>
          )}
          {pino && modo === "fabrica" && (
            <div className="mapbar">
              <button type="button" onClick={confirmarPino}>Confirmar local da fábrica</button>
              <button type="button" className="ghost" onClick={() => setPino(null)}>Cancelar</button>
              <span className="mut">{pino.lat.toFixed(5)}, {pino.lng.toFixed(5)}</span>
            </div>
          )}
        </Mapa>
        <p className="mut" style={{ marginTop: 8 }}>{origem ? `Fábrica marcada${origem.rotulo ? `: ${origem.rotulo}` : ""}.` : "Local da fábrica ainda não confirmado. Sem ele, as regras por distância não funcionam."}</p>
      </section>

      <section className="panel" style={{ marginBottom: 16 }}>
        <h2 style={{ marginTop: 0 }}>2. Regras</h2>
        <p className="mut">Quando mais de uma regra vale para o cliente, o sistema usa a que sai <b>mais barata para ele</b> (frete menos desconto). Se nenhuma vale, usa o frete padrão da aba Vitrine.</p>
        <div className="tablewrap">
          <table className="ltable">
            <thead><tr><th>Regra</th><th>Tipo e local</th><th>Frete</th><th>Grátis a partir de</th><th>Desconto</th><th>Prazo</th><th></th></tr></thead>
            <tbody>
              {regras.map((r) => (
                <tr key={r.id} style={r.ativo ? undefined : { opacity: 0.5 }}>
                  <td data-l="Regra">{r.nome}{!r.ativo && <span className="mut"> (desligada)</span>}</td>
                  <td data-l="Local">{r.tipo === "distancia" ? "Raio" : "Área"}: {descreve(r)}</td>
                  <td data-l="Frete">{brl(r.frete_centavos)}</td>
                  <td data-l="Grátis">{r.frete_gratis_acima_centavos != null ? brl(r.frete_gratis_acima_centavos) : "—"}</td>
                  <td data-l="Desconto">{r.desconto_percent ? `${r.desconto_percent}%` : "—"}</td>
                  <td data-l="Prazo">{r.prazo_dias != null ? `${r.prazo_dias} dias` : "—"}</td>
                  <td>{admin && <><button type="button" className="ghost sm" onClick={() => editar(r)}>Editar</button> <button type="button" className="ghost sm" onClick={() => excluir(r)}>Excluir</button></>}</td>
                </tr>
              ))}
              {!regras.length && <tr><td colSpan={7} className="mut">Nenhuma regra ainda. Use o formulário abaixo.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {admin && temLoja && (
        <form className="panel fgrid" onSubmit={salvar} style={{ marginBottom: 16 }}>
          <h2 className="wide" style={{ margin: 0 }}>{editando ? "Editar regra" : "Nova regra"}</h2>
          <label className="f">Nome da regra<input value={form.nome} maxLength={120} onChange={(e) => set("nome", e.target.value)} placeholder="Ex.: Grande Campinas" required /></label>
          <label className="f">Tipo de regra
            <select value={form.tipo} onChange={(e) => set("tipo", e.target.value as Form["tipo"])}>{Object.entries(TIPOS_UI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </label>
          {form.tipo === "area" && <label className="f">Estado<select value={form.uf} onChange={(e) => set("uf", e.target.value)}>{UFS.map((u) => <option key={u}>{u}</option>)}</select></label>}
          {form.tipo === "area" && <label className="f">Cidade (deixe vazio para o estado inteiro)<input value={form.cidade} maxLength={80} onChange={(e) => set("cidade", e.target.value)} /></label>}
          {form.tipo === "area" && <label className="f">Bairro (deixe vazio para a cidade inteira)<input value={form.bairro} maxLength={80} disabled={!form.cidade.trim()} onChange={(e) => set("bairro", e.target.value)} /></label>}
          {form.tipo === "distancia" && (
            <div className="f wide campo">Raio (km)
              <span className="stepper">
                <button type="button" onClick={() => passo(-1)} aria-label="Diminuir 1 km" title="Diminuir 1 km">−</button>
                <input value={form.km} inputMode="decimal" onChange={(e) => set("km", e.target.value.replace(/[^\d.,]/g, ""))} aria-label="Raio em quilômetros" />
                <button type="button" onClick={() => passo(1)} aria-label="Aumentar 1 km" title="Aumentar 1 km">+</button>
              </span>
            </div>
          )}
          {form.tipo === "distancia" && (
            <div className="f wide campo">Centro do raio
              <span className="seg" role="group" aria-label="Centro do raio">
                <button type="button" className={form.centro === "fabrica" ? "on" : ""} onClick={() => { set("centro", "fabrica"); setModo("fabrica"); }}>Local da fábrica</button>
                <button type="button" className={form.centro === "proprio" ? "on" : ""} onClick={() => set("centro", "proprio")}>Alfinete próprio</button>
              </span>
              {form.centro === "proprio" && (
                <span className="actions" style={{ marginTop: 8 }}>
                  <button type="button" className="ghost" onClick={marcarRegraNoMapa} title="Clique em um ponto do mapa para colocar o alfinete desta regra">📍 Marcar no mapa</button>
                  <input value={form.cLat} onChange={(e) => set("cLat", e.target.value)} placeholder="Latitude" inputMode="decimal" aria-label="Latitude do centro" style={{ width: 150 }} />
                  <input value={form.cLng} onChange={(e) => set("cLng", e.target.value)} placeholder="Longitude" inputMode="decimal" aria-label="Longitude do centro" style={{ width: 150 }} />
                </span>
              )}
              {form.centro === "fabrica" && !origem && <span className="mut">Confirme o local da fábrica no mapa acima, ou use um alfinete próprio.</span>}
            </div>
          )}
          <label className="f">Frete (R$)<input value={form.frete} inputMode="decimal" onChange={(e) => set("frete", e.target.value)} placeholder="0,00 = frete grátis" /></label>
          <label className="f">Frete grátis em compras a partir de (R$), opcional<input value={form.gratis} inputMode="decimal" onChange={(e) => set("gratis", e.target.value)} /></label>
          <label className="f">Desconto promocional (%), opcional<input value={form.desconto} inputMode="decimal" onChange={(e) => set("desconto", e.target.value)} placeholder="Ex.: 5" /></label>
          <label className="f">Prazo de entrega (dias), opcional<input value={form.prazo} inputMode="numeric" onChange={(e) => set("prazo", e.target.value.replace(/\D/g, ""))} /></label>
          <label className="f wide"><span><input type="checkbox" checked={form.ativo} onChange={(e) => set("ativo", e.target.checked)} style={{ width: "auto", marginRight: 8 }} />Regra ligada</span></label>
          <div className="wide actions">
            <button type="submit" disabled={busy}>{busy ? "Salvando…" : editando ? "Salvar alterações" : "Adicionar regra"}</button>
            {editando && <button type="button" className="ghost" onClick={() => { setForm(vazio); setEditando(false); setModo("fabrica"); }}>Cancelar</button>}
          </div>
        </form>
      )}
      {msg && <p className={msg.ok ? "okmsg" : "err"} role="status">{msg.text}</p>}

      {temLoja && (
        <section className="panel">
          <h2 style={{ marginTop: 0 }}>3. Testar um CEP</h2>
          <form onSubmit={simular} className="actions">
            <input value={sim.cep} onChange={(e) => setSim({ ...sim, cep: e.target.value })} placeholder="CEP do cliente" inputMode="numeric" maxLength={9} />
            <input value={sim.qtd} onChange={(e) => setSim({ ...sim, qtd: e.target.value.replace(/\D/g, "") })} style={{ width: 90 }} aria-label="Quantidade" inputMode="numeric" />
            <button type="submit" className="ghost">Simular</button>
          </form>
          <p className="mut" style={{ marginTop: 8 }}>Usa o primeiro produto ativo. A loja precisa estar no ar na aba Vitrine.</p>
          {simRes && <p role="status">{simRes}</p>}
        </section>
      )}
    </>
  );
}
