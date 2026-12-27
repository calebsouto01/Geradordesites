"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useLoja } from "@/lib/loja/useLoja";
import { CANAIS, STATUS_PEDIDO, brl, type Resumo } from "@/lib/loja/types";

export default function PainelLoja() {
  const { supabase, pronto, erro } = useLoja();
  const [r, setR] = useState<Resumo | null>(null);
  const [falhou, setFalhou] = useState(false);

  useEffect(() => {
    if (!pronto) return;
    (async () => {
      const { data, error } = await supabase.rpc("loja_resumo");
      if (error || !data) { setFalhou(true); return; }
      setR(data as Resumo);
    })();
  }, [supabase, pronto]);

  const aguardando = r ? (r.por_status.recebido ?? 0) + (r.por_status.pago ?? 0) + (r.por_status.preparacao ?? 0) : 0;
  const totalMes = r?.por_canal.reduce((s, c) => s + c.total_centavos, 0) ?? 0;

  return (
    <>
      <div className="pagehead">
        <h1>Loja e fábrica</h1>
        <span className="mut">Resumo das vendas de todos os canais, dos pedidos que pedem ação e do estoque.</span>
      </div>
      {(erro || falhou) && <p className="err" role="alert">Não foi possível carregar o painel. Atualize a página para tentar de novo.</p>}
      {!r && !erro && !falhou && <p className="mut">Carregando…</p>}
      {r && (
        <>
          <div className="stats">
            <div className="stat"><span className="mut">Vendas hoje</span><div className="n">{brl(r.vendas_hoje_centavos)}</div></div>
            <div className="stat"><span className="mut">Vendas na semana</span><div className="n">{brl(r.vendas_semana_centavos)}</div></div>
            <div className="stat"><span className="mut">Vendas no mês</span><div className="n">{brl(r.vendas_mes_centavos)}</div></div>
            <div className="stat">
              <span className="mut">Pedidos aguardando ação</span><div className="n">{aguardando}</div>
              <Link href="/loja/pedidos" className="mut">Ver pedidos →</Link>
            </div>
          </div>

          <div className="twocol">
            <section className="panel">
              <h2>Vendas do mês por canal</h2>
              {!r.por_canal.length ? <p className="mut">Nenhuma venda neste mês ainda.</p> : (
                <table className="ltable">
                  <thead><tr><th>Canal</th><th className="num">Pedidos</th><th className="num">Total</th><th className="num">%</th></tr></thead>
                  <tbody>
                    {r.por_canal.map((c) => (
                      <tr key={c.canal}>
                        <td>{CANAIS[c.canal] ?? c.canal}</td>
                        <td className="num">{c.pedidos}</td>
                        <td className="num">{brl(c.total_centavos)}</td>
                        <td className="num">{totalMes ? Math.round((c.total_centavos / totalMes) * 100) : 0}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section className="panel">
              <h2>Pedidos por etapa</h2>
              {!Object.keys(r.por_status).length ? <p className="mut">Nenhum pedido registrado.</p> : (
                <table className="ltable">
                  <tbody>
                    {Object.entries(STATUS_PEDIDO).map(([k, v]) => (
                      <tr key={k}><td>{v}</td><td className="num">{r.por_status[k] ?? 0}</td></tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </div>

          <section className="panel" style={{ marginTop: 16 }}>
            <h2>Estoque baixo</h2>
            {!r.estoque_baixo.length ? <p className="mut">Nenhum produto abaixo do mínimo.</p> : (
              <table className="ltable">
                <thead><tr><th>Produto</th><th className="num">Em estoque</th><th className="num">Mínimo</th></tr></thead>
                <tbody>
                  {r.estoque_baixo.map((p) => (
                    <tr key={p.id}><td>{p.nome}</td><td className={`num ${p.estoque === 0 ? "lbad" : ""}`}>{p.estoque}</td><td className="num">{p.minimo}</td></tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="mut" style={{ marginTop: 10 }}><Link href="/loja/produtos">Gerenciar produtos e estoque →</Link></p>
          </section>
        </>
      )}
    </>
  );
}
