"use client";
import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { mensagemErro } from "@/lib/loja/types";
import { uploadImage } from "@/lib/client/upload";
import { TIPOS, blocoVazio, blocosDeLegado, itemVazio, modeloCompleto, normalizar, type Bloco, type Item, type Tipo } from "@/lib/loja/site";

// Editor do site da empresa: o dono monta o site por seções (banner, textos, fotos...), reordena, liga e desliga.
type Opcoes = { id: string; nome: string }[];

function CampoImagem({ valor, onChange, rotulo }: { valor: string; onChange: (v: string) => void; rotulo: string }) {
  const [env, setEnv] = useState(false);
  const [erro, setErro] = useState("");
  async function enviar(f?: File) {
    if (!f) return;
    setEnv(true); setErro("");
    const r = await uploadImage(f, "foto");
    setEnv(false);
    if (r.error || !r.url) return setErro(r.error ?? "Não foi possível enviar a imagem.");
    onChange(r.url);
  }
  return (
    <div className="f wide">{rotulo}
      <span style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        {valor && <img src={valor} alt="" width={96} height={64} style={{ objectFit: "cover", borderRadius: 10, border: "1px solid var(--line)" }} />}
        <input type="file" accept="image/png,image/jpeg,image/webp" disabled={env} onChange={(e) => { enviar(e.target.files?.[0]); e.target.value = ""; }} />
        {valor && <button type="button" className="ghost sm" onClick={() => onChange("")}>Remover imagem</button>}
        {env && <span className="mut">Enviando…</span>}
      </span>
      {erro && <span className="err">{erro}</span>}
    </div>
  );
}

function Destino({ valor, onChange, secoes, rotulo }: { valor: string; onChange: (v: string) => void; secoes: Opcoes; rotulo: string }) {
  const tipo = valor === "loja" || valor === "whatsapp" ? valor : valor.startsWith("#") ? "secao" : "link";
  return (
    <div className="f">{rotulo}
      <span style={{ display: "flex", gap: 6 }}>
        <select value={tipo} onChange={(e) => onChange(e.target.value === "secao" ? (secoes[0] ? "#" + secoes[0].id : "loja") : e.target.value === "link" ? "https://" : e.target.value)}>
          <option value="loja">Loja online</option><option value="whatsapp">WhatsApp</option><option value="secao">Uma seção do site</option><option value="link">Endereço de internet</option>
        </select>
        {tipo === "secao" && <select value={valor} onChange={(e) => onChange(e.target.value)}>{secoes.map((s) => <option key={s.id} value={"#" + s.id}>{s.nome}</option>)}</select>}
        {tipo === "link" && <input value={valor} onChange={(e) => onChange(e.target.value)} placeholder="https://" maxLength={300} />}
      </span>
    </div>
  );
}

function Botoes({ b, up, secoes }: { b: Bloco; up: (p: Partial<Bloco>) => void; secoes: Opcoes }) {
  return (
    <>
      <label className="f">Botão principal: texto<input value={b.botao1Texto} maxLength={40} onChange={(e) => up({ botao1Texto: e.target.value })} placeholder="Deixe vazio para não mostrar" /></label>
      <Destino rotulo="Botão principal: abre" valor={b.botao1Destino} onChange={(v) => up({ botao1Destino: v })} secoes={secoes} />
      {(b.tipo === "hero" || b.tipo === "chamada") && <>
        <label className="f">Segundo botão: texto<input value={b.botao2Texto} maxLength={40} onChange={(e) => up({ botao2Texto: e.target.value })} placeholder="Opcional" /></label>
        <Destino rotulo="Segundo botão: abre" valor={b.botao2Destino} onChange={(v) => up({ botao2Destino: v })} secoes={secoes} />
      </>}
    </>
  );
}

function Itens({ b, up, secoes }: { b: Bloco; up: (p: Partial<Bloco>) => void; secoes: Opcoes }) {
  const t = b.tipo;
  const comTexto = t === "passos" || t === "cartoes" || t === "historia";
  const comFoto = t === "passos" || t === "cartoes" || t === "galeria";
  const set = (i: number, p: Partial<Item>) => up({ itens: b.itens.map((x, k) => (k === i ? { ...x, ...p } : x)) });
  const mover = (i: number, d: number) => { const n = [...b.itens]; const j = i + d; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; up({ itens: n }); };
  const rot = t === "lista" ? "Item" : t === "galeria" ? "Foto" : t === "historia" ? "Marco" : t === "passos" ? "Etapa" : "Cartão";
  return (
    <div className="wide" style={{ display: "grid", gap: 10 }}>
      <p className="grp" style={{ margin: 0 }}>{rot === "Foto" ? "Fotos" : rot + "s"}</p>
      {b.itens.map((it, i) => (
        <div key={i} className="panel fgrid" style={{ background: "var(--card2)" }}>
          <div className="wide" style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <b>{rot} {i + 1}</b><span style={{ flex: 1 }} />
            <button type="button" className="ghost sm" disabled={i === 0} onClick={() => mover(i, -1)} aria-label={`Subir ${rot.toLowerCase()} ${i + 1}`}>▲</button>
            <button type="button" className="ghost sm" disabled={i === b.itens.length - 1} onClick={() => mover(i, 1)} aria-label={`Descer ${rot.toLowerCase()} ${i + 1}`}>▼</button>
            <button type="button" className="ghost sm" onClick={() => up({ itens: b.itens.filter((_, k) => k !== i) })}>Remover</button>
          </div>
          {comFoto && <CampoImagem rotulo="Foto" valor={it.imagem} onChange={(v) => set(i, { imagem: v })} />}
          <label className="f wide">{t === "galeria" ? "Legenda" : "Título"}<input value={it.titulo} maxLength={120} onChange={(e) => set(i, { titulo: e.target.value })} /></label>
          {comTexto && <label className="f wide">Texto<textarea rows={2} maxLength={800} value={it.texto} onChange={(e) => set(i, { texto: e.target.value })} /></label>}
          {t === "cartoes" && <>
            <label className="f wide">Etiquetas (separadas por vírgula)<input value={it.tags} maxLength={200} onChange={(e) => set(i, { tags: e.target.value })} placeholder="Indústria, Construção civil" /></label>
            <label className="f">Botão: texto<input value={it.botaoTexto} maxLength={40} onChange={(e) => set(i, { botaoTexto: e.target.value })} placeholder="Ex.: Pedir orçamento" /></label>
            <Destino rotulo="Botão: abre" valor={it.botaoDestino} onChange={(v) => set(i, { botaoDestino: v })} secoes={secoes} />
          </>}
        </div>
      ))}
      <div><button type="button" className="ghost" onClick={() => up({ itens: [...b.itens, itemVazio()] })} disabled={b.itens.length >= 24}>+ Adicionar {rot.toLowerCase()}</button></div>
    </div>
  );
}

function Numeros({ b, up }: { b: Bloco; up: (p: Partial<Bloco>) => void }) {
  const set = (i: number, p: Partial<{ valor: string; rotulo: string }>) => up({ numeros: b.numeros.map((x, k) => (k === i ? { ...x, ...p } : x)) });
  return (
    <div className="wide" style={{ display: "grid", gap: 8 }}>
      <p className="grp" style={{ margin: 0 }}>Números de destaque (até 6)</p>
      {b.numeros.map((n, i) => (
        <div key={i} style={{ display: "flex", gap: 8 }}>
          <input style={{ width: 110 }} value={n.valor} maxLength={20} onChange={(e) => set(i, { valor: e.target.value })} placeholder="450+" aria-label={`Número ${i + 1}`} />
          <input style={{ flex: 1 }} value={n.rotulo} maxLength={60} onChange={(e) => set(i, { rotulo: e.target.value })} placeholder="clientes atendidos" aria-label={`Descrição do número ${i + 1}`} />
          <button type="button" className="ghost sm" onClick={() => up({ numeros: b.numeros.filter((_, k) => k !== i) })}>Remover</button>
        </div>
      ))}
      <div><button type="button" className="ghost" disabled={b.numeros.length >= 6} onClick={() => up({ numeros: [...b.numeros, { valor: "", rotulo: "" }] })}>+ Adicionar número</button></div>
    </div>
  );
}

function EditorBloco({ b, up, secoes }: { b: Bloco; up: (p: Partial<Bloco>) => void; secoes: Opcoes }) {
  const t = b.tipo;
  return (
    <div className="fgrid" style={{ marginTop: 10 }}>
      <p className="mut wide" style={{ margin: 0 }}>{TIPOS[t].ajuda}</p>
      <label className="f">Nome no menu do topo (vazio = não aparece)<input value={b.menu} maxLength={30} onChange={(e) => up({ menu: e.target.value })} /></label>
      {t !== "chamada" && <label className="f">Etiqueta pequena acima do título<input value={b.etiqueta} maxLength={60} onChange={(e) => up({ etiqueta: e.target.value })} placeholder="Ex.: Produtos" /></label>}
      <label className="f wide">Título<input value={b.titulo} maxLength={160} onChange={(e) => up({ titulo: e.target.value })} /></label>
      <label className="f wide">{t === "texto" ? "Texto" : "Texto de apoio"}<textarea rows={t === "texto" ? 6 : 2} maxLength={3000} value={b.texto} onChange={(e) => up({ texto: e.target.value })} /></label>
      {(t === "hero" || t === "texto") && <CampoImagem rotulo={t === "hero" ? "Banner (imagem de fundo do topo)" : "Imagem ao lado do texto"} valor={b.imagem} onChange={(v) => up({ imagem: v })} />}
      {(t === "hero" || t === "chamada" || t === "texto" || t === "loja") && (t === "loja" ? <label className="f">Texto do botão da loja<input value={b.botao1Texto} maxLength={40} onChange={(e) => up({ botao1Texto: e.target.value })} placeholder="Visitar a loja online" /></label> : <Botoes b={b} up={up} secoes={secoes} />)}
      {t === "loja" && <label className="f wide"><span><input type="checkbox" checked={b.mostrarProdutos} onChange={(e) => up({ mostrarProdutos: e.target.checked })} style={{ width: "auto", marginRight: 8 }} />Mostrar produtos da loja em destaque (até 4, os mais recentes com foto)</span></label>}
      {(t === "hero" || t === "historia") && <Numeros b={b} up={up} />}
      {(t === "passos" || t === "cartoes" || t === "galeria" || t === "historia" || t === "lista") && <Itens b={b} up={up} secoes={secoes} />}
      {t === "contato" && <>
        <label className="f wide">Endereço<input value={b.endereco} maxLength={240} onChange={(e) => up({ endereco: e.target.value })} /></label>
        <label className="f">Horário de atendimento<input value={b.horario} maxLength={160} onChange={(e) => up({ horario: e.target.value })} /></label>
        <label className="f">WhatsApp (vazio = o da aba Vitrine)<input value={b.whatsapp} maxLength={30} inputMode="tel" onChange={(e) => up({ whatsapp: e.target.value })} /></label>
        <label className="f">E-mail<input type="email" value={b.email} maxLength={160} onChange={(e) => up({ email: e.target.value })} /></label>
        <label className="f">Instagram (sem o @)<input value={b.instagram} maxLength={60} onChange={(e) => up({ instagram: e.target.value })} /></label>
        <label className="f wide"><span><input type="checkbox" checked={b.formulario} onChange={(e) => up({ formulario: e.target.checked })} style={{ width: "auto", marginRight: 8 }} />Mostrar formulário de orçamento (abre o WhatsApp com a mensagem pronta)</span></label>
      </>}
    </div>
  );
}

export default function SiteEmpresaForm({ supabase, donoId, slug, dono }: { supabase: SupabaseClient; donoId: string; slug: string; dono: boolean }) {
  const [ok, setOk] = useState(false);
  const [ativo, setAtivo] = useState(false);
  const [cor, setCor] = useState("#4f46e5");
  const [blocos, setBlocos] = useState<Bloco[]>([]);
  const [aberto, setAberto] = useState<string | null>(null);
  const [novo, setNovo] = useState<Tipo>("texto");
  const [busy, setBusy] = useState(false);
  const [sujo, setSujo] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from("loja_config").select("nome, descricao, whatsapp, site_ativo, site_cor, site_blocos, site_titulo, site_sobre, site_diferenciais, site_endereco, site_horario, site_email, site_instagram").maybeSingle();
      if (data) {
        setAtivo(data.site_ativo); if (data.site_cor) setCor(data.site_cor);
        const salvos = normalizar(data.site_blocos);
        setBlocos(salvos.length ? salvos : blocosDeLegado({ nome: data.nome, descricao: data.descricao, whatsapp: data.whatsapp, titulo: data.site_titulo, sobre: data.site_sobre, diferenciais: data.site_diferenciais, endereco: data.site_endereco, horario: data.site_horario, email: data.site_email, instagram: data.site_instagram }));
        setSujo(!salvos.length);
      }
      setOk(true);
    })();
  }, [supabase]);

  useEffect(() => {
    if (!sujo) return;
    const f = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", f);
    return () => window.removeEventListener("beforeunload", f);
  }, [sujo]);

  const alterar = (fn: (b: Bloco[]) => Bloco[]) => { setBlocos(fn); setSujo(true); setMsg(null); };
  const up = (id: string, p: Partial<Bloco>) => alterar((l) => l.map((b) => (b.id === id ? { ...b, ...p } : b)));
  const mover = (i: number, d: number) => alterar((l) => { const n = [...l]; const j = i + d; if (j < 0 || j >= n.length) return l; [n[i], n[j]] = [n[j], n[i]]; return n; });
  const secoes: Opcoes = blocos.map((b) => ({ id: b.id, nome: b.menu || b.titulo || TIPOS[b.tipo].nome }));

  function modelo() {
    if (blocos.length && !window.confirm("Isto substitui as seções atuais por um modelo completo de exemplo. Deseja continuar?")) return;
    const m = modeloCompleto(""); alterar(() => m); setAberto(m[0].id);
  }

  async function salvar() {
    if (!/^#[0-9a-fA-F]{6}$/.test(cor)) return setMsg({ ok: false, text: "Escolha uma cor válida." });
    for (const b of blocos) for (const d of [b.botao1Destino, b.botao2Destino, ...b.itens.map((i) => i.botaoDestino)]) if (d.startsWith("http") && !/^https:\/\/[^\s]+$/.test(d)) return setMsg({ ok: false, text: "Os endereços de internet dos botões devem começar com https://" });
    if (blocos.some((b) => b.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email.trim()))) return setMsg({ ok: false, text: "Confira o e-mail informado." });
    setBusy(true); setMsg(null);
    const limpo = blocos.map((b) => ({ ...b, instagram: b.instagram.trim().replace(/^@/, "") }));
    const { error } = await supabase.from("loja_config").update({ site_ativo: ativo, site_cor: cor, site_blocos: limpo }).eq("dono_id", donoId);
    setBusy(false);
    if (error) return setMsg({ ok: false, text: error.message.includes("check") ? "O conteúdo ficou grande demais. Reduza textos ou o número de seções." : mensagemErro(error.message) });
    setSujo(false);
    setMsg({ ok: true, text: ativo ? "Site salvo e no ar." : "Site salvo. Ele ainda está desligado para o público." });
  }

  const link = typeof window !== "undefined" ? `${window.location.origin}/empresa/${slug}` : "";
  if (!ok) return null;
  return (
    <section className="panel" style={{ marginTop: 16 }}>
      <h2 style={{ marginTop: 0 }}>Site da empresa</h2>
      <p className="mut">Monte o site por seções: banner, textos, fotos, produtos, história e contato. Reordene com ▲ ▼, ligue ou desligue cada seção e envie suas fotos. Nome, apresentação e WhatsApp vêm dos campos acima.</p>

      <div className="fgrid" style={{ marginBottom: 12 }}>
        <label className="f"><span><input type="checkbox" checked={ativo} onChange={(e) => { setAtivo(e.target.checked); setSujo(true); setMsg(null); }} disabled={!dono} style={{ width: "auto", marginRight: 8 }} />Site no ar (visível ao público)</span></label>
        <label className="f">Cor principal do site<input type="color" value={cor} onChange={(e) => { setCor(e.target.value); setSujo(true); }} disabled={!dono} style={{ height: 40, padding: 2 }} /></label>
      </div>

      <div style={{ display: "grid", gap: 10 }}>
        {blocos.map((b, i) => {
          const aberta = aberto === b.id;
          return (
            <div key={b.id} className="panel" style={{ background: "var(--card2)", opacity: b.ativo ? 1 : 0.6 }}>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <b style={{ minWidth: 26 }}>{i + 1}º</b>
                <button type="button" className="ghost sm" onClick={() => setAberto(aberta ? null : b.id)} aria-expanded={aberta} style={{ textAlign: "left", flex: 1 }}>
                  {TIPOS[b.tipo].nome}{b.titulo ? ` — ${b.titulo.slice(0, 40)}` : ""} {aberta ? "▾" : "▸ editar"}
                </button>
                {dono && <>
                  <label className="mut" style={{ display: "flex", gap: 4, alignItems: "center" }}><input type="checkbox" checked={b.ativo} onChange={(e) => up(b.id, { ativo: e.target.checked })} style={{ width: "auto" }} />Mostrar</label>
                  <button type="button" className="ghost sm" disabled={i === 0} onClick={() => mover(i, -1)} title="Subir seção" aria-label={`Subir seção ${i + 1}`}>▲</button>
                  <button type="button" className="ghost sm" disabled={i === blocos.length - 1} onClick={() => mover(i, 1)} title="Descer seção" aria-label={`Descer seção ${i + 1}`}>▼</button>
                  <button type="button" className="ghost sm" onClick={() => { if (window.confirm(`Excluir a seção "${TIPOS[b.tipo].nome}"?`)) alterar((l) => l.filter((x) => x.id !== b.id)); }}>Excluir</button>
                </>}
              </div>
              {aberta && dono && <EditorBloco b={b} up={(p) => up(b.id, p)} secoes={secoes} />}
            </div>
          );
        })}
        {!blocos.length && <p className="mut">Nenhuma seção ainda. Adicione uma abaixo ou comece pelo modelo completo.</p>}
      </div>

      {dono && (
        <div className="actions" style={{ marginTop: 12, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <select value={novo} onChange={(e) => setNovo(e.target.value as Tipo)} aria-label="Tipo de seção">{(Object.keys(TIPOS) as Tipo[]).map((t) => <option key={t} value={t}>{TIPOS[t].nome}</option>)}</select>
          <button type="button" className="ghost" disabled={blocos.length >= 30} onClick={() => { const b = blocoVazio(novo); alterar((l) => [...l, b]); setAberto(b.id); }}>+ Adicionar seção</button>
          <button type="button" className="ghost" onClick={modelo}>Usar modelo completo</button>
          <span style={{ flex: 1 }} />
          <button type="button" onClick={salvar} disabled={busy}>{busy ? "Salvando…" : sujo ? "Salvar site (alterações pendentes)" : "Salvar site"}</button>
        </div>
      )}
      {msg && <p className={msg.ok ? "okmsg" : "err"} role="status">{msg.text}</p>}
      <p style={{ marginTop: 10 }}>Endereço do site: <a href={link} target="_blank" rel="noreferrer" style={{ textDecoration: "underline" }}>{link}</a>{" "}<button type="button" className="ghost sm" onClick={() => navigator.clipboard?.writeText(link).then(() => setMsg({ ok: true, text: "Link do site copiado." }))}>Copiar link</button>{!ativo && <span className="mut"> (ainda desligado)</span>}{sujo && <span className="mut"> · salve para ver as mudanças no site</span>}</p>
    </section>
  );
}
