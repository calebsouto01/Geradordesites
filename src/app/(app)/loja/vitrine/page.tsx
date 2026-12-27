"use client";
import { useEffect, useState } from "react";
import { useLoja } from "@/lib/loja/useLoja";
import SiteEmpresaForm from "@/components/SiteEmpresaForm";
import PagamentoMercadoPago from "@/components/PagamentoMercadoPago";
import { deCentavos, mensagemErro, paraCentavos, pode } from "@/lib/loja/types";

const vazio = { slug: "", nome: "", descricao: "", whatsapp: "", ativa: false, frete: "", gratisAcima: "", pagamento: "" };
type Form = typeof vazio;

const slugDe = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);

export default function Vitrine() {
  const { supabase, donoId, papel, pronto, erro } = useLoja();
  const [form, setForm] = useState<Form>(vazio);
  const [existe, setExiste] = useState(false);
  const [carregado, setCarregado] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const admin = pode.equipe(papel);

  useEffect(() => {
    if (!pronto) return;
    (async () => {
      const { data, error } = await supabase.from("loja_config").select("slug, nome, descricao, whatsapp, ativa, frete_fixo_centavos, frete_gratis_acima_centavos, instrucoes_pagamento").maybeSingle();
      if (error) setMsg({ ok: false, text: "Não foi possível carregar a vitrine. Atualize a página." });
      if (data) {
        setExiste(true);
        setForm({ slug: data.slug, nome: data.nome, descricao: data.descricao ?? "", whatsapp: data.whatsapp ?? "", ativa: data.ativa, frete: deCentavos(data.frete_fixo_centavos), gratisAcima: deCentavos(data.frete_gratis_acima_centavos), pagamento: data.instrucoes_pagamento ?? "" });
      }
      setCarregado(true);
    })();
  }, [supabase, pronto]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => { setForm((f) => ({ ...f, [k]: v })); setMsg(null); };

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const slug = form.slug.trim();
    const frete = form.frete.trim() ? paraCentavos(form.frete) : 0;
    const gratis = form.gratisAcima.trim() ? paraCentavos(form.gratisAcima) : null;
    if (!form.nome.trim()) return setMsg({ ok: false, text: "Informe o nome da loja." });
    if (!/^[a-z0-9-]{3,40}$/.test(slug)) return setMsg({ ok: false, text: "O endereço deve ter de 3 a 40 letras minúsculas, números ou hífen." });
    if (frete === null || (form.gratisAcima.trim() && gratis === null)) return setMsg({ ok: false, text: "Confira os valores de frete." });
    setBusy(true); setMsg(null);
    const row = { slug, nome: form.nome.trim(), descricao: form.descricao.trim() || null, whatsapp: form.whatsapp.trim() || null, ativa: form.ativa, frete_fixo_centavos: frete, frete_gratis_acima_centavos: gratis, instrucoes_pagamento: form.pagamento.trim() || null };
    const { error } = existe ? await supabase.from("loja_config").update(row).eq("dono_id", donoId!) : await supabase.from("loja_config").insert({ ...row, dono_id: donoId });
    setBusy(false);
    if (error) return setMsg({ ok: false, text: error.message.includes("duplicate") ? "Este endereço já está em uso. Escolha outro." : mensagemErro(error.message) });
    setExiste(true);
    setMsg({ ok: true, text: form.ativa ? "Vitrine salva e no ar." : "Vitrine salva. Ela ainda está desligada para o público." });
  }

  const link = typeof window !== "undefined" && form.slug ? `${window.location.origin}/online/${form.slug}` : "";

  return (
    <>
      <div className="pagehead">
        <h1>Vitrine (loja própria)</h1>
        <span className="mut">A página em que o cliente final vê os produtos, monta o carrinho e faz o pedido, sem precisar de cadastro.</span>
      </div>
      {erro && <p className="err" role="alert">Não foi possível carregar sua loja. Atualize a página.</p>}
      {!carregado && !erro && <p className="mut">Carregando…</p>}
      {carregado && (
        <form className="panel fgrid" onSubmit={salvar}>
          <label className="f">Nome da loja<input value={form.nome} maxLength={120} onChange={(e) => { set("nome", e.target.value); if (!existe && !form.slug) setForm((f) => ({ ...f, nome: e.target.value, slug: slugDe(e.target.value) })); }} disabled={!admin} required /></label>
          <label className="f">Endereço da loja (parte final do link)<input value={form.slug} maxLength={40} onChange={(e) => set("slug", slugDe(e.target.value))} disabled={!admin} required /></label>
          <label className="f wide">Apresentação (aparece no topo da loja)<textarea rows={2} maxLength={1000} value={form.descricao} onChange={(e) => set("descricao", e.target.value)} disabled={!admin} /></label>
          <label className="f">WhatsApp da fábrica<input value={form.whatsapp} maxLength={30} inputMode="tel" onChange={(e) => set("whatsapp", e.target.value)} disabled={!admin} placeholder="(11) 90000-0000" /></label>
          <p className="grp">Frete</p>
          <label className="f">Frete fixo (R$)<input value={form.frete} inputMode="decimal" onChange={(e) => set("frete", e.target.value)} disabled={!admin} placeholder="0,00" /></label>
          <label className="f">Frete grátis em compras a partir de (R$), opcional<input value={form.gratisAcima} inputMode="decimal" onChange={(e) => set("gratisAcima", e.target.value)} disabled={!admin} placeholder="Deixe vazio para nunca dar frete grátis" /></label>
          <p className="mut wide">Este é o frete simples da primeira versão. O frete por região, desenhado no mapa, vem em uma etapa seguinte.</p>
          <p className="grp">Pagamento</p>
          <label className="f wide">Instruções de pagamento (aparecem para o cliente depois do pedido)<textarea rows={4} maxLength={2000} value={form.pagamento} onChange={(e) => set("pagamento", e.target.value)} disabled={!admin} placeholder="Ex.: Pix para a chave 00.000.000/0001-00 (Fábrica X). Envie o comprovante pelo WhatsApp." /></label>
          <label className="f wide"><span><input type="checkbox" checked={form.ativa} onChange={(e) => set("ativa", e.target.checked)} disabled={!admin} style={{ width: "auto", marginRight: 8 }} />Loja no ar (visível ao público)</span></label>
          {admin && <div className="wide actions"><button type="submit" disabled={busy}>{busy ? "Salvando…" : "Salvar vitrine"}</button></div>}
          {!admin && <p className="mut wide">Só o administrador altera a vitrine.</p>}
          {msg && <p className={`wide ${msg.ok ? "okmsg" : "err"}`} role="status">{msg.text}</p>}
          {link && existe && (
            <p className="wide">Link para enviar aos clientes: <a href={link} target="_blank" rel="noreferrer" style={{ textDecoration: "underline" }}>{link}</a>{" "}<button type="button" className="ghost sm" onClick={() => navigator.clipboard?.writeText(link).then(() => setMsg({ ok: true, text: "Link copiado. Pode enviar ao cliente." }))}>Copiar link</button>{!form.ativa && <span className="mut"> (ainda desligada)</span>}</p>
          )}
        </form>
      )}
      {carregado && existe && donoId && <SiteEmpresaForm supabase={supabase} donoId={donoId} slug={form.slug} dono={admin} />}
      {carregado && existe && donoId && <PagamentoMercadoPago supabase={supabase} donoId={donoId} dono={admin} />}
      <p className="mut" style={{ marginTop: 14 }}>Só aparecem na vitrine os produtos ativos e com estoque (ou sob encomenda). Pagamento online por cartão e Pix vem na próxima parte desta etapa.</p>
    </>
  );
}
