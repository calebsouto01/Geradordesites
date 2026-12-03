"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { TONS } from "@/lib/agentes/prompt";
import { usuarioInstagram } from "@/lib/base/types";

const vazio = { nome: "", segmento: "", cidade: "", descricao: "", publico: "", ofertas: "", tom: "amigavel", evitar: "", instagram: "", whatsapp: "" };
type Perfil = typeof vazio;

export default function Empresa() {
  const [supabase] = useState(createClient);
  const [form, setForm] = useState<Perfil>(vazio);
  const [estado, setEstado] = useState<"carregando" | "pronto" | "falhou">("carregando");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      const { data, error } = await supabase.from("perfil_empresa").select(Object.keys(vazio).join(", ")).maybeSingle();
      if (error) { setEstado("falhou"); return; }
      if (data) setForm(Object.fromEntries(Object.entries(vazio).map(([k, v]) => [k, (data as unknown as Record<string, string | null>)[k] ?? v])) as Perfil);
      setEstado("pronto");
    })();
  }, [supabase]);

  const set = (k: keyof Perfil) => (e: { target: { value: string } }) => { setForm((f) => ({ ...f, [k]: e.target.value })); setMsg(null); };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form.nome.trim()) { setMsg({ ok: false, text: "Informe o nome da empresa." }); return; }
    const instagram = usuarioInstagram(form.instagram);
    if (instagram && !/^[A-Za-z0-9._]{1,30}$/.test(instagram)) { setMsg({ ok: false, text: "Confira o usuário do Instagram: use letras, números, ponto ou sublinhado." }); return; }
    setSaving(true); setMsg(null);
    const row = Object.fromEntries(Object.entries({ ...form, instagram }).map(([k, v]) => [k, v.trim() || null]));
    const { data: auth } = await supabase.auth.getUser();
    const { error } = await supabase.from("perfil_empresa").upsert({ ...row, user_id: auth.user?.id });
    setSaving(false);
    if (error) { setMsg({ ok: false, text: "Não foi possível salvar. Tente de novo." }); return; }
    setForm((f) => ({ ...f, instagram }));
    setMsg({ ok: true, text: "Perfil salvo." });
  }

  return (
    <>
      <div className="pagehead">
        <h1>Minha empresa</h1>
        <span className="mut">Estas informações orientam a IA nos conteúdos e nas sugestões. Quanto mais claras, melhor o resultado.</span>
      </div>
      {estado === "carregando" && <p className="mut">Carregando…</p>}
      {estado === "falhou" && <p className="err">Não foi possível carregar o perfil. Atualize a página para tentar de novo.</p>}
      {estado === "pronto" && (
        <form className="panel fgrid" onSubmit={save}>
          <label className="f">Nome da empresa<input value={form.nome} maxLength={120} onChange={set("nome")} required placeholder="Ex.: Hamburgueria do Centro" /></label>
          <label className="f">Segmento<input value={form.segmento} maxLength={80} onChange={set("segmento")} placeholder="Ex.: hamburgueria, clínica, salão" /></label>
          <label className="f">Cidade<input value={form.cidade} maxLength={80} onChange={set("cidade")} placeholder="Ex.: Campinas, SP" /></label>
          <label className="f">Tom de voz
            <select value={form.tom} onChange={set("tom")}>{Object.entries(TONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </label>
          <label className="f">Instagram<input value={form.instagram} maxLength={120} onChange={set("instagram")} placeholder="@suaempresa" /></label>
          <label className="f">WhatsApp<input value={form.whatsapp} maxLength={30} inputMode="tel" onChange={set("whatsapp")} placeholder="(11) 90000-0000" /></label>
          <label className="f wide">O que a empresa faz<textarea rows={3} maxLength={2000} value={form.descricao} onChange={set("descricao")} placeholder="Conte em poucas frases o que você oferece e o que diferencia o seu negócio." /></label>
          <label className="f wide">Público<textarea rows={2} maxLength={1000} value={form.publico} onChange={set("publico")} placeholder="Quem compra de você: idade, bairro, interesses…" /></label>
          <label className="f wide">Produtos, serviços e preços<textarea rows={5} maxLength={4000} value={form.ofertas} onChange={set("ofertas")} placeholder="Um item por linha. Ex.: Combo clássico, R$ 32" /></label>
          <label className="f wide">O que a IA deve evitar<textarea rows={2} maxLength={1000} value={form.evitar} onChange={set("evitar")} placeholder="Assuntos, palavras ou promessas que não devem aparecer." /></label>
          <div className="wide actions">
            <button type="submit" disabled={saving}>{saving ? "Salvando…" : "Salvar perfil"}</button>
          </div>
          {msg && <p className={`wide ${msg.ok ? "mut" : "err"}`} role="status">{msg.text}</p>}
        </form>
      )}
    </>
  );
}
