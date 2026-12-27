"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLoja } from "@/lib/loja/useLoja";
import { brl, deCentavos, mensagemErro, paraCentavos, pode } from "@/lib/loja/types";

const Mapa = dynamic(() => import("@/components/MapaOrigem"), { ssr: false, loading: () => <p className="mut">Carregando mapa…</p> });

type Regra = { id: number; nome: string; tipo: "estado" | "cidade" | "bairro" | "distancia" | "km"; uf: string | null; cidade: string | null; bairro: string | null; distancia_max_km: number | null; centro_lat: number | null; centro_lng: number | null; preco_km_centavos: number | null; usa_peso: boolean; preco_kg_centavos: number | null; frete_centavos: number; frete_gratis_acima_centavos: number | null; desconto_percent: number; prazo_dias: number | null; ativo: boolean; prioridade: number };
const TIPOS_UI = { km: "Km (preço por quilômetro rodado)", distancia: "Raio (a partir de um alfinete)", local: "Local fixo (estado ou cidade)" } as const;
const UFS = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];
const vazio = { id: 0, nome: "", tipo: "local" as "km" | "distancia" | "local", precoKm: "", kmMax: "", usaPeso: false, precoKg: "", uf: "SP", cidade: "", bairro: "", km: "50", centro: "fabrica" as "fabrica" | "proprio", cLat: "", cLng: "", frete: "", gratis: "", desconto: "", prazo: "", ativo: true };
type Form = typeof vazio;

const freteTxt = (r: Regra) => [
  r.tipo === "km" ? `${r.frete_centavos ? brl(r.frete_centavos) + " + " : ""}${brl(r.preco_km_centavos ?? 0)}/km` : brl(r.frete_centavos),
  r.usa_peso ? `+ ${brl(r.preco_kg_centavos ?? 0)}/kg` : "",
].filter(Boolean).join(" ");
const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const descreve = (r: Regra) => r.tipo === "km" ? `a partir da fábrica${r.distancia_max_km ? `, até ${r.distancia_max_km} km` : ""}` : r.tipo === "estado" ? r.uf : r.tipo === "cidade" ? `${r.cidade}/${r.uf}` : r.tipo === "bairro" ? `${r.bairro}, ${r.cidade}/${r.uf}` : `até ${r.distancia_max_km} km ${r.centro_lat != null ? "do alfinete da regra" : "da fábrica"}`;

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
  const [arrasto, setArrasto] = useState<number | null>(null);
  const [cidades, setCidades] = useState<string[]>([]);
  const cacheCidades = useRef<Record<string, string[]>>({});
  const [modo, setModo] = useState<"fabrica" | "regra">("fabrica");
  const mapaRef = useRef<HTMLElement>(null);
  const [alterando, setAlterando] = useState(false); // trava do local da fábrica: só com o botão ligado algo pode mudar
  const [pino, setPino] = useState<{ lat: number; lng: number } | null>(null);
  const [sim, setSim] = useState({ cep: "", qtd: "1" });
  const [simRes, setSimRes] = useState("");

  const carregar = useCallback(async () => {
    const [r, c] = await Promise.all([
      supabase.from("loja_frete_regras").select("id, nome, tipo, uf, cidade, bairro, distancia_max_km, centro_lat, centro_lng, preco_km_centavos, usa_peso, preco_kg_centavos, frete_centavos, frete_gratis_acima_centavos, desconto_percent, prazo_dias, ativo, prioridade").order("prioridade").order("id"),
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

  // Lista de cidades do estado escolhido (IBGE), para o campo de busca de cidade.
  useEffect(() => {
    if (form.tipo !== "local") return;
    const uf = form.uf;
    if (cacheCidades.current[uf]) { setCidades(cacheCidades.current[uf]); return; }
    setCidades([]);
    let vivo = true;
    fetch(`https://servicodados.ibge.gov.br/api/v1/localidades/estados/${uf}/municipios?orderBy=nome`).then((r) => r.json()).then((l: { nome: string }[]) => {
      if (!vivo || !Array.isArray(l)) return;
      cacheCidades.current[uf] = l.map((c) => c.nome);
      setCidades(cacheCidades.current[uf]);
    }).catch(() => { /* sem a lista, o campo aceita digitação livre */ });
    return () => { vivo = false; };
  }, [form.tipo, form.uf]);

  async function confirmarPino() {
    if (!pino || !alterando) return;
    if (origem && !window.confirm("ATENÇÃO: isto vai SUBSTITUIR o local atual da fábrica.\n\nTodos os cálculos de frete por km e por raio passarão a partir do novo local.\n\nDeseja realmente trocar o local da fábrica?")) return;
    await salvarOrigem(pino.lat, pino.lng, busca.trim() || "Local marcado no mapa");
    setPino(null); setPainel(null); setAlterando(false); // volta a travar
  }

  function alternarTrava() {
    if (alterando) { setAlterando(false); setPino(null); setPainel(null); setMsg({ ok: true, text: "Local da fábrica travado." }); return; }
    setAlterando(true);
    setMsg({ ok: true, text: origem ? "Alteração do local da fábrica liberada. Nada muda até você confirmar." : "Marque o local da fábrica no mapa e confirme." });
  }

  function inserirManual(e: React.FormEvent) {
    e.preventDefault();
    const lat = Number(manual.lat.trim().replace(",", ".")), lng = Number(manual.lng.trim().replace(",", "."));
    if (!manual.lat.trim() || !manual.lng.trim() || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180)
      return setMsg({ ok: false, text: "Coordenadas inválidas. A latitude vai de -90 a 90 e a longitude de -180 a 180." });
    if (!alterando) return;
    setPino({ lat, lng });
    setMsg({ ok: true, text: "Alfinete colocado. Arraste-o para ajustar e confirme." });
  }

  function minhaLocalizacao() {
    if (!alterando) return;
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
    if (!busca.trim() || !alterando) return;
    setMsg(null);
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&q=${encodeURIComponent(busca)}`).then((x) => x.json()).catch(() => null);
    if (!r?.length) return setMsg({ ok: false, text: "Endereço não encontrado. Tente com cidade e estado, ou clique no mapa." });
    if (!alterando) return;
    setPino({ lat: parseFloat(r[0].lat), lng: parseFloat(r[0].lon) });
    setMsg({ ok: true, text: "Alfinete colocado. Arraste-o para o ponto exato e confirme." });
  }

  function editar(r: Regra) {
    setForm({ id: r.id, nome: r.nome, tipo: r.tipo === "km" ? "km" as const : r.tipo === "distancia" ? "distancia" as const : "local" as const, precoKm: deCentavos(r.preco_km_centavos), kmMax: r.tipo === "km" ? r.distancia_max_km?.toString() ?? "" : "", usaPeso: r.usa_peso, precoKg: deCentavos(r.preco_kg_centavos), uf: r.uf ?? "SP", cidade: r.cidade ?? "", bairro: r.bairro ?? "", km: r.distancia_max_km?.toString() ?? "50", centro: r.centro_lat != null ? "proprio" as const : "fabrica" as const, cLat: r.centro_lat?.toString() ?? "", cLng: r.centro_lng?.toString() ?? "", frete: deCentavos(r.frete_centavos), gratis: deCentavos(r.frete_gratis_acima_centavos), desconto: r.desconto_percent ? String(r.desconto_percent) : "", prazo: r.prazo_dias?.toString() ?? "", ativo: r.ativo });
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
    const precoKm = form.precoKm.trim() ? paraCentavos(form.precoKm) : null;
    const precoKg = form.precoKg.trim() ? paraCentavos(form.precoKg) : null;
    const kmMax = form.kmMax.trim() ? Number(form.kmMax.replace(",", ".")) : null;
    if (form.tipo === "km" && precoKm === null) return setMsg({ ok: false, text: "Informe o preço por quilômetro. Ex.: 1,50" });
    if (form.tipo === "km" && form.kmMax.trim() && (!kmMax || kmMax <= 0)) return setMsg({ ok: false, text: "A distância máxima deve ser maior que zero (ou deixe vazio)." });
    if (form.tipo === "km" && !origem) return setMsg({ ok: false, text: "Confirme primeiro o local da fábrica no mapa: o cálculo por km parte dele." });
    const comPeso = form.usaPeso && form.tipo !== "distancia";
    if (comPeso && precoKg === null) return setMsg({ ok: false, text: "Informe o preço por quilo (kg) para somar o peso do pedido." });
    if (form.tipo === "local" && form.cidade.trim() && cidades.length && !cidades.some((c) => norm(c) === norm(form.cidade))) return setMsg({ ok: false, text: "Escolha uma cidade da lista sugerida para o estado selecionado." });
    const cLat = Number(form.cLat.replace(",", ".")), cLng = Number(form.cLng.replace(",", "."));
    const centroOk = form.cLat.trim() !== "" && form.cLng.trim() !== "" && Number.isFinite(cLat) && Number.isFinite(cLng) && Math.abs(cLat) <= 90 && Math.abs(cLng) <= 180;
    if (form.tipo === "distancia" && form.centro === "proprio" && !centroOk) return setMsg({ ok: false, text: "Marque o alfinete da regra no mapa ou informe latitude e longitude válidas." });
    if (form.tipo === "distancia" && form.centro === "fabrica" && !origem) return setMsg({ ok: false, text: "Confirme primeiro o local da fábrica no mapa, ou use um alfinete próprio para esta regra." });
    // Área predefinida: só o estado = estado inteiro; com cidade = cidade; com cidade e bairro = bairro.
    // Local fixo: só o estado = estado inteiro; com cidade = cidade (regras antigas por bairro continuam valendo).
    const t: Regra["tipo"] = form.tipo === "km" ? "km" : form.tipo === "distancia" ? "distancia" : form.bairro.trim() ? "bairro" : form.cidade.trim() ? "cidade" : "estado";
    const semUf = t === "distancia" || t === "km";
    const row = {
      nome: form.nome.trim(), tipo: t, uf: semUf ? null : form.uf, cidade: t === "cidade" || t === "bairro" ? form.cidade.trim() : null, bairro: t === "bairro" ? form.bairro.trim() : null,
      distancia_max_km: t === "distancia" ? km : t === "km" ? kmMax : null, preco_km_centavos: t === "km" ? precoKm : null, usa_peso: comPeso, preco_kg_centavos: comPeso ? precoKg : null, centro_lat: t === "distancia" && form.centro === "proprio" ? cLat : null, centro_lng: t === "distancia" && form.centro === "proprio" ? cLng : null, frete_centavos: frete, frete_gratis_acima_centavos: gratis, desconto_percent: desc, prazo_dias: form.prazo.trim() ? Number(form.prazo) : null, ativo: form.ativo,
    };
    setBusy(true);
    const { error } = form.id ? await supabase.from("loja_frete_regras").update(row).eq("id", form.id) : await supabase.from("loja_frete_regras").insert({ ...row, dono_id: donoId });
    setBusy(false);
    if (error) return setMsg({ ok: false, text: mensagemErro(error.message) });
    setForm(vazio); setEditando(false); setModo("fabrica"); setMsg({ ok: true, text: "Regra salva." });
    carregar();
  }

  // Move a regra da posição "de" para "para" e grava a nova ordem (1 = prioridade máxima).
  async function reordenar(de: number, para: number) {
    if (!admin || de === para || para < 0 || para >= regras.length) return;
    const nova = [...regras];
    const [m] = nova.splice(de, 1);
    nova.splice(para, 0, m);
    const antes = regras;
    setRegras(nova.map((r, i) => ({ ...r, prioridade: i + 1 })));
    const { error } = await supabase.rpc("loja_reordenar_regras", { p_ids: nova.map((r) => r.id) });
    if (error) { setRegras(antes); setMsg({ ok: false, text: "Não foi possível salvar a nova ordem. Tente de novo." }); return; }
    setMsg({ ok: true, text: `Regra "${m.nome}" agora é a prioridade ${para + 1}.` });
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
    setSimRes(`${en.bairro ? en.bairro + ", " : ""}${en.cidade}/${en.uf}: regra "${c.regra}"${c.prioridade ? ` (prioridade ${c.prioridade})` : ""}. Frete ${c.frete_centavos ? brl(c.frete_centavos) : "grátis"}${c.desconto_centavos ? `, desconto ${brl(c.desconto_centavos)}` : ""}${c.prazo_dias ? `, prazo ${c.prazo_dias} dias` : ""}${c.distancia_km != null ? `, a ${c.distancia_km} km da fábrica` : ""}. Total do teste: ${brl(c.total_centavos)}.`);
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
        <p className="mut">O local da fábrica fica <b>travado</b>: nada o altera por engano. Para mudar, ligue o botão <b>⌖ Alterar local da fábrica</b> sobre o mapa; só então a busca, a localização, as coordenadas e o clique no mapa funcionam.</p>
        <Mapa origem={origem} raios={raios} pino={pino} pinoRegra={pinoRegra} kmRegra={kmRegra} modo={modo}
          onPino={(lat, lng) => { if (admin && temLoja && alterando) { setPino({ lat, lng }); setMsg(null); } }}
          onPinoRegra={(lat, lng) => { setForm((f) => ({ ...f, centro: "proprio", cLat: lat.toFixed(6), cLng: lng.toFixed(6) })); setModo("fabrica"); }}>
          {admin && temLoja && modo === "fabrica" && (
            <>
              <div className="maptools" role="toolbar" aria-label="Local da fábrica">
                <button type="button" className={`maptool${alterando ? " ativo" : ""}`} aria-pressed={alterando} title={alterando ? "Alteração liberada: clique para travar o local da fábrica" : "Local da fábrica travado: clique para liberar a alteração"} aria-label="Alterar local da fábrica" onClick={alternarTrava}>
                  <svg viewBox="0 0 32 32" width="22" height="22" aria-hidden="true"><circle cx="16" cy="16" r="10" fill="none" stroke="currentColor" strokeWidth="3" /><path d="M16 2v8M16 22v8M2 16h8M22 16h8" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /></svg>
                </button>
                {alterando && <>
                  <button type="button" className={`maptool${painel === "endereco" ? " ativo" : ""}`} title="Buscar por endereço" aria-label="Buscar por endereço" onClick={() => setPainel(painel === "endereco" ? null : "endereco")}>🔎</button>
                  <button type="button" className="maptool" title="Usar minha localização" aria-label="Usar minha localização" onClick={minhaLocalizacao}>📍</button>
                  <button type="button" className={`maptool${painel === "manual" ? " ativo" : ""}`} title="Inserir manualmente (latitude e longitude)" aria-label="Inserir manualmente" onClick={() => setPainel(painel === "manual" ? null : "manual")}>✏️</button>
                </>}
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
          {pino && alterando && modo === "fabrica" && (
            <div className="mapbar">
              <button type="button" onClick={confirmarPino}>{origem ? "Substituir local da fábrica" : "Confirmar local da fábrica"}</button>
              <button type="button" className="ghost" onClick={() => setPino(null)}>Cancelar</button>
              <span className="mut">{pino.lat.toFixed(5)}, {pino.lng.toFixed(5)}</span>
            </div>
          )}
        </Mapa>
        <p className="mut" style={{ marginTop: 8 }}>{origem ? `🔒 Local da fábrica fixo${origem.rotulo ? `: ${origem.rotulo}` : ""}.` : "Local da fábrica ainda não confirmado. Sem ele, as regras por distância não funcionam."}</p>
      </section>

      <section className="panel" style={{ marginBottom: 16 }}>
        <h2 style={{ marginTop: 0 }}>2. Regras</h2>
        <p className="mut">O sistema percorre a lista de cima para baixo e usa a <b>primeira regra que vale</b> para o endereço do cliente (a prioridade <b>1</b> é a máxima). O preço não decide: só a ordem. Se nenhuma vale, usa o frete padrão da aba Vitrine. {admin && <>Para mudar a prioridade, <b>arraste a linha</b> ou use as setas ▲ ▼.</>}</p>
        <div className="tablewrap">
          <table className="ltable">
            <thead><tr><th>Prioridade</th><th>Regra</th><th>Tipo e local</th><th>Frete</th><th>Grátis a partir de</th><th>Desconto</th><th>Prazo</th><th></th></tr></thead>
            <tbody>
              {regras.map((r, i) => (
                <tr key={r.id} style={r.ativo ? undefined : { opacity: 0.5 }}
                  draggable={admin} onDragStart={() => setArrasto(r.id)} onDragEnd={() => setArrasto(null)}
                  onDragOver={(e) => { if (admin && arrasto !== null) e.preventDefault(); }}
                  onDrop={(e) => { e.preventDefault(); if (arrasto !== null) { const de = regras.findIndex((x) => x.id === arrasto); if (de >= 0) reordenar(de, i); } setArrasto(null); }}
                  className={arrasto === r.id ? "arrastando" : undefined}>
                  <td data-l="Prioridade" style={{ whiteSpace: "nowrap" }}>
                    {admin && <span className="grip" title="Arraste para mudar a prioridade" aria-hidden>⠿</span>} <b>{i + 1}º</b>{" "}
                    {admin && <>
                      <button type="button" className="ghost sm" disabled={i === 0} onClick={() => reordenar(i, i - 1)} title="Subir (aumenta a prioridade)" aria-label={`Subir a regra ${r.nome}`}>▲</button>{" "}
                      <button type="button" className="ghost sm" disabled={i === regras.length - 1} onClick={() => reordenar(i, i + 1)} title="Descer (diminui a prioridade)" aria-label={`Descer a regra ${r.nome}`}>▼</button>
                    </>}
                  </td>
                  <td data-l="Regra">{r.nome}{!r.ativo && <span className="mut"> (desligada)</span>}</td>
                  <td data-l="Local">{r.tipo === "km" ? "Km" : r.tipo === "distancia" ? "Raio" : "Local fixo"}: {descreve(r)}</td>
                  <td data-l="Frete">{freteTxt(r)}</td>
                  <td data-l="Grátis">{r.frete_gratis_acima_centavos != null ? brl(r.frete_gratis_acima_centavos) : "—"}</td>
                  <td data-l="Desconto">{r.desconto_percent ? `${r.desconto_percent}%` : "—"}</td>
                  <td data-l="Prazo">{r.prazo_dias != null ? `${r.prazo_dias} dias` : "—"}</td>
                  <td>{admin && <><button type="button" className="ghost sm" onClick={() => editar(r)}>Editar</button> <button type="button" className="ghost sm" onClick={() => excluir(r)}>Excluir</button></>}</td>
                </tr>
              ))}
              {!regras.length && <tr><td colSpan={8} className="mut">Nenhuma regra ainda. Use o formulário abaixo.</td></tr>}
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
          {form.tipo === "local" && <label className="f">Estado<select value={form.uf} onChange={(e) => { set("uf", e.target.value); set("cidade", ""); }}>{UFS.map((u) => <option key={u}>{u}</option>)}</select></label>}
          {form.tipo === "local" && (
            <label className="f">Cidade (comece a digitar; vazio = estado inteiro)
              <input value={form.cidade} maxLength={80} list="lista-cidades" autoComplete="off" onChange={(e) => set("cidade", e.target.value)} placeholder={cidades.length ? "Buscar cidade…" : "Carregando cidades…"} />
              <datalist id="lista-cidades">{cidades.map((c) => <option key={c} value={c} />)}</datalist>
            </label>
          )}
          {form.tipo === "km" && (
            <label className="f">Preço por km (R$)<input value={form.precoKm} inputMode="decimal" onChange={(e) => set("precoKm", e.target.value)} placeholder="Ex.: 1,50" /></label>
          )}
          {form.tipo === "km" && (
            <label className="f">Atende até quantos km (opcional)<input value={form.kmMax} inputMode="decimal" onChange={(e) => set("kmMax", e.target.value.replace(/[^\d.,]/g, ""))} placeholder="Vazio = sem limite" /></label>
          )}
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
          <label className="f">{form.tipo === "km" ? "Taxa base (R$), opcional" : "Frete (R$)"}<input value={form.frete} inputMode="decimal" onChange={(e) => set("frete", e.target.value)} placeholder={form.tipo === "km" ? "Soma-se ao valor por km" : "0,00 = frete grátis"} /></label>
          {form.tipo !== "distancia" && (
            <div className="f wide campo">
              <label style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={form.usaPeso} onChange={(e) => set("usaPeso", e.target.checked)} style={{ width: "auto" }} />Somar o peso dos produtos do pedido no frete</label>
              {form.usaPeso && (
                <span className="actions">
                  <input value={form.precoKg} inputMode="decimal" onChange={(e) => set("precoKg", e.target.value)} placeholder="Preço por kg (R$). Ex.: 2,00" aria-label="Preço por quilo" style={{ width: 240 }} />
                  <span className="mut">Frete = {form.tipo === "km" ? "taxa base + km × preço do km" : "valor do frete"} + peso total (kg) × preço do kg. Produtos sem peso cadastrado contam zero.</span>
                </span>
              )}
            </div>
          )}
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
