"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ATORES, MODULOS, STATUS, dataHora, statusAtual, type Acao, type Aprovacao } from "@/lib/base/types";

type Aba = "pendentes" | "decididas" | "historico";
const ABAS: [Aba, string][] = [["pendentes", "Pendentes"], ["decididas", "Decididas"], ["historico", "Histórico"]];

export default function Aprovacoes() {
  const [supabase] = useState(createClient);
  const router = useRouter();
  const [aba, setAba] = useState<Aba>("pendentes");
  const [pedidos, setPedidos] = useState<Aprovacao[]>([]);
  const [acoes, setAcoes] = useState<Acao[]>([]);
  const [notas, setNotas] = useState<Record<number, string>>({});
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    const campos = "id, modulo, tipo, titulo, resumo, status, nota, expira_em, decidido_em, created_at";
    const [pend, dec, h] = await Promise.all([
      supabase.from("aprovacoes").select(campos).eq("status", "pendente").order("created_at", { ascending: false }).limit(100),
      supabase.from("aprovacoes").select(campos).neq("status", "pendente").order("created_at", { ascending: false }).limit(50),
      supabase.from("historico_acoes").select("id, modulo, ator, acao, detalhe, created_at").order("created_at", { ascending: false }).order("id", { ascending: false }).limit(100),
    ]);
    if (pend.error || dec.error || h.error) setErr("Não foi possível carregar as aprovações. Atualize a página para tentar de novo.");
    setPedidos([...((pend.data as Aprovacao[]) ?? []), ...((dec.data as Aprovacao[]) ?? [])]);
    setAcoes((h.data as Acao[]) ?? []);
    setLoaded(true);
  }, [supabase]);
  useEffect(() => { load(); }, [load]);

  // Recarrega a lista e o contador do menu.
  async function atualizar() { await load(); router.refresh(); }

  async function decidir(a: Aprovacao, aprovar: boolean) {
    setBusy(true); setErr("");
    const { data, error } = await supabase.rpc("decidir_aprovacao", { p_id: a.id, p_aprovar: aprovar, p_nota: notas[a.id] ?? null });
    if (error) setErr(error.message.includes("ja_decidida") ? "Este pedido já tinha sido decidido." : "Não foi possível registrar a decisão. Tente de novo.");
    else if (data === "expirado") setErr("O prazo deste pedido terminou, então ele não foi aprovado nem recusado.");
    await atualizar();
    setBusy(false);
  }

  async function exemplo() {
    setBusy(true); setErr("");
    const { error } = await supabase.rpc("criar_aprovacao_exemplo");
    if (error) setErr("Não foi possível criar o exemplo.");
    await atualizar();
    setBusy(false);
  }

  const pendentes = pedidos.filter((p) => statusAtual(p) === "pendente");
  const lista = aba === "pendentes" ? pendentes : pedidos.filter((p) => statusAtual(p) !== "pendente");

  return (
    <>
      <div className="pagehead">
        <h1>Aprovações</h1>
        <span className="mut">Nada é executado sem a sua decisão. Aqui ficam os pedidos da IA e o registro do que aconteceu.</span>
      </div>
      <div className="seg apabas" role="tablist">
        {ABAS.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={aba === k} className={aba === k ? "on" : ""} onClick={() => setAba(k)}>
            {label}{k === "pendentes" && pendentes.length ? ` (${pendentes.length})` : ""}
          </button>
        ))}
      </div>
      {err && <p className="err" role="alert">{err}</p>}
      {!loaded && <p className="mut">Carregando…</p>}

      {loaded && aba !== "historico" && (
        <div className="aplist">
          {!lista.length && (
            <div className="panel empty">
              <p>{aba === "pendentes" ? "Nenhum pedido esperando por você." : "Nenhum pedido decidido ainda."}</p>
              {aba === "pendentes" && <button className="ghost" disabled={busy} onClick={exemplo}>Criar pedido de exemplo</button>}
            </div>
          )}
          {lista.map((a) => {
            const s = statusAtual(a);
            return (
              <article key={a.id} className="panel apitem">
                <div className="aphead">
                  <span className="badge">{MODULOS[a.modulo] ?? a.modulo}</span>
                  {s !== "pendente" && <span className={`badge ${s === "aprovado" || s === "executado" ? "" : "late"}`}>{STATUS[s] ?? s}</span>}
                  <span className="mut">
                    {s !== "pendente" ? (a.decidido_em ? dataHora(a.decidido_em) : "prazo encerrado") : a.expira_em ? `vale até ${dataHora(a.expira_em)}` : dataHora(a.created_at)}
                  </span>
                </div>
                <h2>{a.titulo}</h2>
                {a.resumo && <p className="apresumo">{a.resumo}</p>}
                {a.nota && <p className="mut">Sua observação: {a.nota}</p>}
                {s === "pendente" && (
                  <>
                    <label className="f">Observação (opcional)
                      <input value={notas[a.id] ?? ""} maxLength={500} onChange={(e) => setNotas({ ...notas, [a.id]: e.target.value })} placeholder="Ex.: trocar o horário" />
                    </label>
                    <div className="actions">
                      <button disabled={busy} onClick={() => decidir(a, true)}>Aprovar</button>
                      <button className="ghost" disabled={busy} onClick={() => decidir(a, false)}>Recusar</button>
                    </div>
                  </>
                )}
              </article>
            );
          })}
        </div>
      )}

      {loaded && aba === "historico" && (
        <div className="panel">
          {!acoes.length ? <p className="empty">Nada registrado ainda.</p> : (
            <table className="vtable">
              <thead><tr><th>Quando</th><th>Quem</th><th>O que aconteceu</th></tr></thead>
              <tbody>
                {acoes.map((h) => (
                  <tr key={h.id}>
                    <td className="mut">{dataHora(h.created_at)}</td>
                    <td>{ATORES[h.ator] ?? h.ator}</td>
                    <td>{h.acao}<br /><span className="mut">{MODULOS[h.modulo] ?? h.modulo}{h.detalhe ? ` · ${h.detalhe}` : ""}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </>
  );
}
