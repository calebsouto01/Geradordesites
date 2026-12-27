"use client";
import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { mensagemErro } from "@/lib/loja/types";

const vazio = { ativo: false, titulo: "", sobre: "", diferenciais: "", endereco: "", horario: "", email: "", instagram: "" };

// Tela "Vitrine": conteúdo do site da empresa (página pública /empresa/<endereço> com a seção "Conheça nossa loja online").
export default function SiteEmpresaForm({ supabase, donoId, slug, dono }: { supabase: SupabaseClient; donoId: string; slug: string; dono: boolean }) {
  const [f, setF] = useState(vazio);
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from("loja_config").select("site_ativo, site_titulo, site_sobre, site_diferenciais, site_endereco, site_horario, site_email, site_instagram").maybeSingle();
      if (data) setF({ ativo: data.site_ativo, titulo: data.site_titulo ?? "", sobre: data.site_sobre ?? "", diferenciais: data.site_diferenciais ?? "", endereco: data.site_endereco ?? "", horario: data.site_horario ?? "", email: data.site_email ?? "", instagram: data.site_instagram ?? "" });
      setOk(true);
    })();
  }, [supabase]);

  const set = <K extends keyof typeof vazio>(k: K, v: (typeof vazio)[K]) => { setF((x) => ({ ...x, [k]: v })); setMsg(null); };

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (f.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) return setMsg({ ok: false, text: "Confira o e-mail informado." });
    setBusy(true); setMsg(null);
    const { error } = await supabase.from("loja_config").update({
      site_ativo: f.ativo, site_titulo: f.titulo.trim() || null, site_sobre: f.sobre.trim() || null, site_diferenciais: f.diferenciais.trim() || null,
      site_endereco: f.endereco.trim() || null, site_horario: f.horario.trim() || null, site_email: f.email.trim() || null, site_instagram: f.instagram.trim().replace(/^@/, "") || null,
    }).eq("dono_id", donoId);
    setBusy(false);
    if (error) return setMsg({ ok: false, text: mensagemErro(error.message) });
    setMsg({ ok: true, text: f.ativo ? "Site salvo e no ar." : "Site salvo. Ele ainda está desligado para o público." });
  }

  const link = typeof window !== "undefined" ? `${window.location.origin}/empresa/${slug}` : "";
  if (!ok) return null;
  return (
    <section className="panel" style={{ marginTop: 16 }}>
      <h2 style={{ marginTop: 0 }}>Site da empresa</h2>
      <p className="mut">Página de apresentação da fábrica, com a seção “Conheça nossa loja online” que leva o cliente à loja. O nome, a apresentação e o WhatsApp vêm dos campos acima.</p>
      <form onSubmit={salvar} className="fgrid">
        <label className="f wide">Frase de destaque (título principal)<input value={f.titulo} maxLength={120} onChange={(e) => set("titulo", e.target.value)} disabled={!dono} placeholder="Ex.: Qualidade de fábrica, direto para a sua casa" /></label>
        <label className="f wide">Sobre a empresa<textarea rows={5} maxLength={3000} value={f.sobre} onChange={(e) => set("sobre", e.target.value)} disabled={!dono} placeholder="Conte a história, o que a fábrica produz e o que a diferencia." /></label>
        <label className="f wide">Diferenciais (um por linha, até 6)<textarea rows={4} maxLength={800} value={f.diferenciais} onChange={(e) => set("diferenciais", e.target.value)} disabled={!dono} placeholder={"Entrega para todo o Brasil\nVenda para empresas (CNPJ)\nFabricação sob encomenda"} /></label>
        <label className="f">Endereço<input value={f.endereco} maxLength={240} onChange={(e) => set("endereco", e.target.value)} disabled={!dono} /></label>
        <label className="f">Horário de atendimento<input value={f.horario} maxLength={160} onChange={(e) => set("horario", e.target.value)} disabled={!dono} placeholder="Seg a sex, das 8h às 18h" /></label>
        <label className="f">E-mail de contato<input value={f.email} maxLength={160} type="email" onChange={(e) => set("email", e.target.value)} disabled={!dono} /></label>
        <label className="f">Instagram (sem o @)<input value={f.instagram} maxLength={60} onChange={(e) => set("instagram", e.target.value)} disabled={!dono} /></label>
        <label className="f wide"><span><input type="checkbox" checked={f.ativo} onChange={(e) => set("ativo", e.target.checked)} disabled={!dono} style={{ width: "auto", marginRight: 8 }} />Site no ar (visível ao público)</span></label>
        {dono && <div className="wide actions"><button type="submit" disabled={busy}>{busy ? "Salvando…" : "Salvar site"}</button></div>}
        {msg && <p className={`wide ${msg.ok ? "okmsg" : "err"}`} role="status">{msg.text}</p>}
        <p className="wide">Endereço do site: <a href={link} target="_blank" rel="noreferrer" style={{ textDecoration: "underline" }}>{link}</a>{" "}<button type="button" className="ghost sm" onClick={() => navigator.clipboard?.writeText(link).then(() => setMsg({ ok: true, text: "Link do site copiado." }))}>Copiar link</button>{!f.ativo && <span className="mut"> (ainda desligado)</span>}</p>
      </form>
    </section>
  );
}
