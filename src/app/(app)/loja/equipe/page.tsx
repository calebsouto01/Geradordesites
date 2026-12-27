"use client";
import { useCallback, useEffect, useState } from "react";
import { useLoja } from "@/lib/loja/useLoja";
import { PAPEIS, mensagemErro, pode } from "@/lib/loja/types";

type Membro = { user_id: string; email: string | null; papel: string };

const DESCRICAO: Record<string, string> = {
  admin: "Vê e faz tudo, inclusive cadastrar a equipe.",
  vendas: "Cadastra produtos, cria pedidos, atende encomendas e confirma pagamentos.",
  expedicao: "Ajusta estoque, prepara e envia os pedidos.",
  financeiro: "Confere pagamentos e acompanha os pedidos.",
};

export default function Equipe() {
  const { supabase, papel, pronto, erro } = useLoja();
  const [membros, setMembros] = useState<Membro[]>([]);
  const [carregado, setCarregado] = useState(false);
  const [email, setEmail] = useState("");
  const [funcao, setFuncao] = useState("vendas");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.from("loja_membros").select("user_id, email, papel").order("created_at");
    if (error) setMsg({ ok: false, text: "Não foi possível carregar a equipe. Atualize a página." });
    setMembros((data as Membro[]) ?? []);
    setCarregado(true);
  }, [supabase]);
  useEffect(() => { if (pronto) carregar(); }, [pronto, carregar]);

  async function adicionar(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) return setMsg({ ok: false, text: "Informe o e-mail da pessoa." });
    setBusy(true); setMsg(null);
    const { error } = await supabase.rpc("loja_adicionar_membro", { p_email: email, p_papel: funcao });
    setBusy(false);
    if (error) return setMsg({ ok: false, text: mensagemErro(error.message) });
    setEmail(""); setMsg({ ok: true, text: "Pessoa adicionada à equipe." });
    await carregar();
  }

  async function remover(m: Membro) {
    if (!confirm(`Remover ${m.email ?? "esta pessoa"} da equipe? O acesso à loja termina agora.`)) return;
    const { error } = await supabase.rpc("loja_remover_membro", { p_user: m.user_id });
    if (error) return setMsg({ ok: false, text: mensagemErro(error.message) });
    await carregar();
  }

  const admin = pode.equipe(papel);

  return (
    <>
      <div className="pagehead">
        <h1>Equipe</h1>
        <span className="mut">Poucas pessoas, cada uma com a sua função. Cada função vê e faz só o que lhe cabe.</span>
      </div>
      {erro && <p className="err" role="alert">Não foi possível carregar sua loja. Atualize a página.</p>}
      {msg && <p className={msg.ok ? "okmsg" : "err"} role="status">{msg.text}</p>}

      <div className="twocol">
        <section className="panel">
          <h2>Pessoas com acesso</h2>
          {!carregado && <p className="mut">Carregando…</p>}
          {carregado && !membros.length && <p className="mut">{admin ? "Você ainda não adicionou ninguém. Só você acessa a loja." : "Você faz parte da equipe como " + (PAPEIS[papel ?? ""] ?? "") + "."}</p>}
          {membros.length > 0 && (
            <table className="ltable">
              <thead><tr><th>E-mail</th><th>Função</th><th /></tr></thead>
              <tbody>
                {membros.map((m) => (
                  <tr key={m.user_id}>
                    <td>{m.email ?? "—"}</td><td>{PAPEIS[m.papel] ?? m.papel}</td>
                    <td>{admin && <button className="sm ghost" onClick={() => remover(m)}>Remover</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {admin && (
            <form className="fgrid" onSubmit={adicionar} style={{ marginTop: 16 }}>
              <label className="f wide">E-mail da pessoa (ela precisa ter criado a conta)<input type="email" value={email} maxLength={160} onChange={(e) => setEmail(e.target.value)} /></label>
              <label className="f wide">Função
                <select value={funcao} onChange={(e) => setFuncao(e.target.value)}>{Object.entries(PAPEIS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
              </label>
              <div className="wide actions"><button type="submit" disabled={busy}>{busy ? "Adicionando…" : "Adicionar à equipe"}</button></div>
            </form>
          )}
        </section>

        <section className="panel">
          <h2>O que cada função faz</h2>
          <table className="ltable"><tbody>
            {Object.entries(PAPEIS).map(([k, v]) => <tr key={k}><td><b>{v}</b></td><td className="mut">{DESCRICAO[k]}</td></tr>)}
          </tbody></table>
        </section>
      </div>
    </>
  );
}
