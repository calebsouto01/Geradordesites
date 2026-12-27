import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createAnonClient } from "@/lib/supabase/anon";
import { ETAPAS_CLIENTE, STATUS_CLIENTE, apenasDigitos, type PedidoPublico } from "@/lib/loja/publico";
import { brl, dataHora } from "@/lib/loja/types";
import PagarAgora from "@/components/loja-virtual/PagarAgora";
import PedidoAcoes from "@/components/loja-virtual/PedidoAcoes";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Seu pedido", robots: { index: false, follow: false } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function Pedido({ params }: { params: Promise<{ slug: string; token: string }> }) {
  const { slug, token } = await params;
  if (!/^[a-z0-9-]{3,40}$/.test(slug) || !UUID.test(token)) notFound();
  const { data } = await createAnonClient().rpc("loja_pedido_status", { p_slug: slug, p_token: token });
  const p = data as PedidoPublico | null;
  if (!p) notFound();
  const zap = p.whatsapp ? apenasDigitos(p.whatsapp) : "";
  const zapLink = zap ? `https://wa.me/${zap.length <= 11 ? `55${zap}` : zap}?text=${encodeURIComponent(`Olá! Fiz o pedido #${p.numero} na loja ${p.loja}.`)}` : "";

  return (
    <main className="lv-wrap lv-estreito">
      <header className="lv-topo"><Link href={`/online/${slug}`} className="lv-marca">{p.loja}</Link><Link href={`/online/${slug}/consultar`} className="lv-link">Consultar outro pedido</Link></header>
      <section className="lv-card">
        <h1>Pedido #{p.numero}</h1>
        <p className="lv-ok">{p.status === "recebido" ? "Recebemos o seu pedido. Obrigado, " + p.cliente_nome.split(" ")[0] + "!" : STATUS_CLIENTE[p.status] ?? p.status}</p>
        <p className="lv-mut">Situação: <b>{STATUS_CLIENTE[p.status] ?? p.status}</b> · feito em {dataHora(p.created_at)}</p>
        {p.rastreio && <p>Código de rastreio: <b>{p.rastreio}</b></p>}

        <ol className="lv-linha-tempo" aria-label="Andamento do pedido">
          {(p.status === "cancelado" ? p.etapas.map((e) => e.status) : ETAPAS_CLIENTE).map((st) => {
            const feito = p.etapas.find((e) => e.status === st);
            const atual = st === p.status;
            return (
              <li key={st} className={`${feito ? "feito" : ""}${atual ? " atual" : ""}${st === "cancelado" ? " cancelado" : ""}`}>
                <span className="lv-bolinha" aria-hidden>{feito ? "✓" : ""}</span>
                <span><b>{STATUS_CLIENTE[st] ?? st}</b>{feito && <small>{dataHora(feito.em)}</small>}</span>
              </li>
            );
          })}
        </ol>

        {p.status === "recebido" && p.pagamento_online && <PagarAgora slug={slug} token={token} />}
        {p.status === "recebido" && p.instrucoes_pagamento && (
          <div className="lv-aviso"><b>Como pagar</b><p style={{ whiteSpace: "pre-wrap", margin: "6px 0 0" }}>{p.instrucoes_pagamento}</p></div>
        )}
        {p.status === "recebido" && !p.instrucoes_pagamento && <p className="lv-aviso">A fábrica vai entrar em contato com você para combinar o pagamento.</p>}

        <table className="lv-tab">
          <tbody>
            {p.itens.map((i, k) => <tr key={k}><td>{i.quantidade} × {i.nome}</td><td className="lv-num">{brl(i.quantidade * i.preco_centavos)}</td></tr>)}
            <tr><td className="lv-mut">Frete</td><td className="lv-num">{p.frete_centavos ? brl(p.frete_centavos) : "Grátis"}</td></tr>
            {p.desconto_centavos > 0 && <tr><td className="lv-mut">Desconto</td><td className="lv-num">− {brl(p.desconto_centavos)}</td></tr>}
            <tr><td><b>Total</b></td><td className="lv-num"><b>{brl(p.total_centavos)}</b></td></tr>
          </tbody>
        </table>
        {(p.endereco || p.cidade) && <p className="lv-mut">Entrega em: {[p.endereco, [p.cidade, p.uf].filter(Boolean).join("/")].filter(Boolean).join(", ")}</p>}
        <p className="lv-mut">Guarde esta página: o endereço dela é o seu acompanhamento do pedido. Se perder, use “Consultar pedido” com o número e o telefone ou e-mail da compra.</p>
        <PedidoAcoes slug={slug} token={token} numero={p.numero} />
        {zapLink && <a className="lv-btn" href={zapLink} target="_blank" rel="noreferrer">Falar com a fábrica no WhatsApp</a>}
        <p><Link href={`/online/${slug}`} className="lv-link">← Voltar à loja</Link></p>
      </section>
    </main>
  );
}
