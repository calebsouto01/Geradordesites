"use client";
import { useCallback, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

type Estado = { conectado: boolean; conta: string | null; temSegredoWebhook: boolean; webhookUrl: string };

// Tela "Vitrine": ligar o pagamento online. Basta colar a chave (Access Token) do Mercado Pago; o resto já está pronto.
export default function PagamentoMercadoPago({ supabase, donoId, dono }: { supabase: SupabaseClient; donoId: string; dono: boolean }) {
  const [st, setSt] = useState<Estado | null>(null);
  const [ativo, setAtivo] = useState(false);
  const [token, setToken] = useState("");
  const [segredo, setSegredo] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [copiado, setCopiado] = useState(false);

  const carregar = useCallback(async () => {
    const [r, c] = await Promise.all([
      fetch("/api/loja/mercadopago/chave").then((x) => x.json().then((j) => ({ ok: x.ok, j }))).catch(() => null),
      supabase.from("loja_config").select("mp_ativo").maybeSingle(),
    ]);
    if (r?.ok) setSt(r.j as Estado); else setMsg({ ok: false, text: r?.j?.error ?? "Não foi possível consultar o pagamento online." });
    setAtivo(!!c.data?.mp_ativo);
  }, [supabase]);
  useEffect(() => { if (dono) carregar(); }, [dono, carregar]);

  async function salvarChave(e: React.FormEvent) {
    e.preventDefault();
    if (!token.trim() && !segredo.trim()) return setMsg({ ok: false, text: "Cole a chave de acesso (Access Token) do Mercado Pago." });
    setBusy(true); setMsg(null);
    const res = await fetch("/api/loja/mercadopago/chave", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...(token.trim() ? { token: token.trim() } : {}), ...(segredo.trim() ? { webhookSecret: segredo.trim() } : {}) }) }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (!res?.ok) return setMsg({ ok: false, text: j.error ?? "Não foi possível guardar a chave." });
    setToken(""); setSegredo("");
    setMsg({ ok: true, text: `Mercado Pago conectado: ${j.conta}.` });
    carregar();
  }

  async function alternar(v: boolean) {
    setBusy(true); setMsg(null);
    const { error } = await supabase.from("loja_config").update({ mp_ativo: v }).eq("dono_id", donoId);
    setBusy(false);
    if (error) return setMsg({ ok: false, text: "Não foi possível alterar. Tente de novo." });
    setAtivo(v);
    setMsg({ ok: true, text: v ? "Pagamento online ligado: os clientes serão levados ao Mercado Pago." : "Pagamento online desligado: os clientes recebem as instruções de pagamento." });
  }

  async function remover() {
    if (!window.confirm("Remover a chave do Mercado Pago? O pagamento online será desligado.")) return;
    setBusy(true);
    await fetch("/api/loja/mercadopago/chave", { method: "DELETE" }).catch(() => null);
    setBusy(false); setAtivo(false); setMsg({ ok: true, text: "Chave removida." });
    carregar();
  }

  if (!dono) return null;
  return (
    <section className="panel" style={{ marginTop: 16 }}>
      <h2 style={{ marginTop: 0 }}>Pagamento online (Mercado Pago)</h2>
      <p className="mut">O cliente paga com Pix, cartão ou boleto no Mercado Pago e o pedido passa sozinho para “Pago”. Sem a chave, a loja segue com as instruções de pagamento acima.</p>

      {st?.conectado ? (
        <>
          <p className="okmsg">Conectado: {st.conta}</p>
          <label className="f wide"><span><input type="checkbox" checked={ativo} disabled={busy} onChange={(e) => alternar(e.target.checked)} style={{ width: "auto", marginRight: 8 }} />Cobrar pelo Mercado Pago na loja</span></label>
        </>
      ) : <p className="mut"><b>Ainda não conectado.</b> Siga os passos abaixo e cole a chave.</p>}

      <form onSubmit={salvarChave} className="fgrid" style={{ marginTop: 10 }}>
        <label className="f wide">{st?.conectado ? "Trocar a chave de acesso (Access Token)" : "Chave de acesso (Access Token)"}
          <input type="password" value={token} onChange={(e) => { setToken(e.target.value); setMsg(null); }} autoComplete="off" spellCheck={false} placeholder="APP_USR-…" />
        </label>
        <label className="f wide">Chave secreta do webhook (opcional, mais segurança){st?.temSegredoWebhook ? " — já cadastrada" : ""}
          <input type="password" value={segredo} onChange={(e) => { setSegredo(e.target.value); setMsg(null); }} autoComplete="off" spellCheck={false} placeholder="Assinatura secreta do webhook" />
        </label>
        <div className="wide actions">
          <button type="submit" disabled={busy}>{busy ? "Verificando…" : st?.conectado ? "Salvar alterações" : "Conectar Mercado Pago"}</button>
          {st?.conectado && <button type="button" className="ghost" onClick={remover} disabled={busy}>Remover chave</button>}
        </div>
        {msg && <p className={`wide ${msg.ok ? "okmsg" : "err"}`} role="status">{msg.text}</p>}
      </form>

      <details style={{ marginTop: 12 }}>
        <summary style={{ cursor: "pointer" }}>Passo a passo no Mercado Pago</summary>
        <ol className="mut" style={{ lineHeight: 1.7 }}>
          <li>Entre em <b>mercadopago.com.br/developers</b> → <b>Suas integrações</b> → crie uma aplicação (tipo “Pagamentos online”, Checkout Pro).</li>
          <li>Em <b>Credenciais de produção</b>, copie o <b>Access Token</b> e cole acima. (Para testar sem cobrar de verdade, use as credenciais de teste.)</li>
          <li>Em <b>Webhooks</b>, escolha o evento <b>Pagamentos</b> e informe este endereço de notificação:
            {st && <> <code style={{ wordBreak: "break-all" }}>{st.webhookUrl}</code>{" "}<button type="button" className="ghost sm" onClick={() => navigator.clipboard?.writeText(st.webhookUrl).then(() => setCopiado(true))}>{copiado ? "Copiado" : "Copiar"}</button></>}
          </li>
          <li>(Opcional) Copie a <b>assinatura secreta</b> do webhook e cole no campo acima.</li>
          <li>Volte aqui e marque <b>Cobrar pelo Mercado Pago na loja</b>. Faça uma compra de teste.</li>
        </ol>
      </details>
    </section>
  );
}
