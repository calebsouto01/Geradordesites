"use client";
import { useCallback, useEffect, useState } from "react";
import { useLoja } from "@/lib/loja/useLoja";
import {
  CANAIS, STATUS_PEDIDO, brl, dataHora, mensagemErro, paraCentavos, pode, podeCancelar, proximaEtapa,
  type Pedido, type PedidoEvento, type PedidoItem, type Produto,
} from "@/lib/loja/types";

const CAMPOS = "id, numero, canal, canal_ref, status, tipo_cliente, cliente_nome, cliente_documento, cliente_email, cliente_telefone, cep, endereco, cidade, uf, subtotal_centavos, frete_centavos, desconto_centavos, total_centavos, rastreio, observacao, created_at";
const clienteVazio = { nome: "", tipo: "pf", documento: "", email: "", telefone: "", cep: "", endereco: "", cidade: "", uf: "" };
type Linha = { produto: string; quantidade: string };

export default function Pedidos() {
  const { supabase, papel, pronto, erro } = useLoja();
  const [lista, setLista] = useState<Pedido[]>([]);
  const [carregado, setCarregado] = useState(false);
  const [filtroStatus, setFiltroStatus] = useState("");
  const [filtroCanal, setFiltroCanal] = useState("");
  const [sel, setSel] = useState<Pedido | null>(null);
  const [itens, setItens] = useState<PedidoItem[]>([]);
  const [eventos, setEventos] = useState<PedidoEvento[]>([]);
  const [rastreio, setRastreio] = useState("");
  const [nota, setNota] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // novo pedido
  const [novo, setNovo] = useState(false);
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [cliente, setCliente] = useState(clienteVazio);
  const [canal, setCanal] = useState("manual");
  const [canalRef, setCanalRef] = useState("");
  const [linhas, setLinhas] = useState<Linha[]>([{ produto: "", quantidade: "1" }]);
  const [frete, setFrete] = useState("");
  const [desconto, setDesconto] = useState("");
  const [obs, setObs] = useState("");

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.from("loja_pedidos").select(CAMPOS).order("created_at", { ascending: false }).limit(300);
    if (error) setMsg({ ok: false, text: "Não foi possível carregar os pedidos. Atualize a página." });
    const l = (data as Pedido[]) ?? [];
    setLista(l);
    setSel((s) => (s ? l.find((p) => p.id === s.id) ?? null : s));
    setCarregado(true);
  }, [supabase]);
  useEffect(() => { if (pronto) carregar(); }, [pronto, carregar]);

  useEffect(() => {
    if (!sel) { setItens([]); setEventos([]); return; }
    let vivo = true;
    (async () => {
      const [i, e] = await Promise.all([
        supabase.from("loja_pedido_itens").select("id, pedido_id, nome, quantidade, preco_centavos").eq("pedido_id", sel.id).order("id"),
        supabase.from("loja_pedido_eventos").select("id, pedido_id, status, nota, created_at").eq("pedido_id", sel.id).order("created_at").order("id"),
      ]);
      if (!vivo) return;
      setItens((i.data as PedidoItem[]) ?? []); setEventos((e.data as PedidoEvento[]) ?? []);
    })();
    return () => { vivo = false; };
  }, [supabase, sel]);

  async function abrirNovo() {
    setNovo(true); setSel(null); setMsg(null);
    const { data } = await supabase.from("loja_produtos").select("id, nome, sku, descricao, preco_centavos, preco_cnpj_centavos, estoque, estoque_minimo, sob_encomenda, ativo").eq("ativo", true).order("nome").limit(1000);
    setProdutos((data as Produto[]) ?? []);
  }

  const precoDe = (p: Produto) => (cliente.tipo === "pj" && p.preco_cnpj_centavos !== null ? p.preco_cnpj_centavos : p.preco_centavos);
  const subtotal = linhas.reduce((s, l) => {
    const p = produtos.find((x) => String(x.id) === l.produto);
    const q = Number.parseInt(l.quantidade, 10);
    return p && q > 0 ? s + precoDe(p) * q : s;
  }, 0);
  const freteC = paraCentavos(frete) ?? 0;
  const descC = paraCentavos(desconto) ?? 0;
  const total = Math.max(subtotal + freteC - descC, 0);

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    if (!cliente.nome.trim()) return setMsg({ ok: false, text: "Informe o nome do cliente." });
    const validas = linhas.filter((l) => l.produto);
    if (!validas.length) return setMsg({ ok: false, text: "Inclua ao menos um produto." });
    const itensEnvio = validas.map((l) => ({ produto_id: Number(l.produto), quantidade: Number.parseInt(l.quantidade, 10) }));
    if (itensEnvio.some((i) => !Number.isInteger(i.quantidade) || i.quantidade <= 0)) return setMsg({ ok: false, text: "Confira as quantidades." });
    if (frete.trim() && paraCentavos(frete) === null) return setMsg({ ok: false, text: "O valor do frete está inválido." });
    if (desconto.trim() && paraCentavos(desconto) === null) return setMsg({ ok: false, text: "O valor do desconto está inválido." });
    setBusy(true); setMsg(null);
    const { error } = await supabase.rpc("loja_criar_pedido", {
      p_canal: canal, p_canal_ref: canalRef.trim() || null, p_cliente: cliente, p_itens: itensEnvio, p_frete: freteC, p_desconto: descC, p_obs: obs.trim() || null,
    });
    setBusy(false);
    if (error) return setMsg({ ok: false, text: mensagemErro(error.message) });
    setNovo(false); setCliente(clienteVazio); setLinhas([{ produto: "", quantidade: "1" }]); setFrete(""); setDesconto(""); setObs(""); setCanalRef(""); setCanal("manual");
    setMsg({ ok: true, text: "Pedido criado." });
    await carregar();
  }

  async function mudar(status: string) {
    if (!sel) return;
    if (status === "cancelado" && !confirm("Cancelar este pedido? O estoque reservado volta para o cadastro.")) return;
    setBusy(true); setMsg(null);
    const { error } = await supabase.rpc("loja_mudar_status", { p_pedido: sel.id, p_status: status, p_nota: nota.trim() || null, p_rastreio: rastreio.trim() || null });
    setBusy(false);
    if (error) return setMsg({ ok: false, text: mensagemErro(error.message) });
    setNota(""); setRastreio("");
    await carregar();
  }

  const visiveis = lista.filter((p) => (!filtroStatus || p.status === filtroStatus) && (!filtroCanal || p.canal === filtroCanal));
  const prox = sel ? proximaEtapa(sel.status, papel) : null;

  return (
    <>
      <div className="pagehead">
        <h1>Pedidos</h1>
        <span className="mut">Todos os pedidos, de qualquer canal, em uma só lista.</span>
      </div>
      {erro && <p className="err" role="alert">Não foi possível carregar sua loja. Atualize a página.</p>}
      {msg && <p className={msg.ok ? "okmsg" : "err"} role="status">{msg.text}</p>}

      {novo && (
        <form className="panel fgrid" onSubmit={criar} style={{ marginBottom: 18 }}>
          <h2 className="wide">Novo pedido</h2>
          <p className="grp">Cliente</p>
          <label className="f">Nome ou razão social<input value={cliente.nome} maxLength={160} onChange={(e) => setCliente({ ...cliente, nome: e.target.value })} required /></label>
          <label className="f">Tipo
            <select value={cliente.tipo} onChange={(e) => setCliente({ ...cliente, tipo: e.target.value })}><option value="pf">Pessoa física</option><option value="pj">Empresa (CNPJ): usa o preço para empresas</option></select>
          </label>
          <label className="f">{cliente.tipo === "pj" ? "CNPJ" : "CPF"}<input value={cliente.documento} maxLength={20} inputMode="numeric" onChange={(e) => setCliente({ ...cliente, documento: e.target.value })} /></label>
          <label className="f">Telefone<input value={cliente.telefone} maxLength={30} inputMode="tel" onChange={(e) => setCliente({ ...cliente, telefone: e.target.value })} /></label>
          <label className="f wide">E-mail<input type="email" value={cliente.email} maxLength={160} onChange={(e) => setCliente({ ...cliente, email: e.target.value })} /></label>
          <label className="f wide">Endereço de entrega<input value={cliente.endereco} maxLength={240} onChange={(e) => setCliente({ ...cliente, endereco: e.target.value })} placeholder="Rua, número, bairro" /></label>
          <div className="wide lrow2">
            <label className="f">CEP<input value={cliente.cep} maxLength={10} inputMode="numeric" onChange={(e) => setCliente({ ...cliente, cep: e.target.value })} /></label>
            <div className="lrow2">
              <label className="f">Cidade<input value={cliente.cidade} maxLength={80} onChange={(e) => setCliente({ ...cliente, cidade: e.target.value })} /></label>
              <label className="f">UF<input value={cliente.uf} maxLength={2} onChange={(e) => setCliente({ ...cliente, uf: e.target.value.toUpperCase() })} /></label>
            </div>
          </div>
          <p className="grp">Origem</p>
          <label className="f">Canal
            <select value={canal} onChange={(e) => setCanal(e.target.value)}>{Object.entries(CANAIS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </label>
          <label className="f">Código do pedido no canal, opcional<input value={canalRef} maxLength={120} onChange={(e) => setCanalRef(e.target.value)} /></label>
          <p className="grp">Itens</p>
          <div className="litens">
            {linhas.map((l, i) => (
              <div className="litem" key={i}>
                <label className="f">Produto
                  <select value={l.produto} onChange={(e) => setLinhas(linhas.map((x, j) => (j === i ? { ...x, produto: e.target.value } : x)))}>
                    <option value="">Escolha…</option>
                    {produtos.map((p) => <option key={p.id} value={p.id}>{p.nome} · {brl(precoDe(p))}{p.sob_encomenda ? " · sob encomenda" : ` · estoque ${p.estoque}`}</option>)}
                  </select>
                </label>
                <label className="f">Qtd.<input value={l.quantidade} inputMode="numeric" onChange={(e) => setLinhas(linhas.map((x, j) => (j === i ? { ...x, quantidade: e.target.value } : x)))} /></label>
                <button type="button" className="ghost sm" disabled={linhas.length === 1} onClick={() => setLinhas(linhas.filter((_, j) => j !== i))}>Remover</button>
              </div>
            ))}
            <div><button type="button" className="ghost sm" disabled={linhas.length >= 100} onClick={() => setLinhas([...linhas, { produto: "", quantidade: "1" }])}>+ Adicionar item</button></div>
          </div>
          <label className="f">Frete (R$)<input value={frete} inputMode="decimal" onChange={(e) => setFrete(e.target.value)} placeholder="0,00" /></label>
          <label className="f">Desconto (R$)<input value={desconto} inputMode="decimal" onChange={(e) => setDesconto(e.target.value)} placeholder="0,00" /></label>
          <label className="f wide">Observações<textarea rows={2} maxLength={2000} value={obs} onChange={(e) => setObs(e.target.value)} /></label>
          <p className="wide"><b>Total: {brl(total)}</b> <span className="mut">(itens {brl(subtotal)} + frete {brl(freteC)} − desconto {brl(descC)})</span></p>
          <div className="wide actions">
            <button type="submit" disabled={busy}>{busy ? "Criando…" : "Criar pedido"}</button>
            <button type="button" className="ghost" onClick={() => { setNovo(false); setMsg(null); }}>Cancelar</button>
          </div>
        </form>
      )}

      <div className="lbar">
        <label className="f">Etapa
          <select value={filtroStatus} onChange={(e) => setFiltroStatus(e.target.value)}><option value="">Todas</option>{Object.entries(STATUS_PEDIDO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </label>
        <label className="f">Canal
          <select value={filtroCanal} onChange={(e) => setFiltroCanal(e.target.value)}><option value="">Todos</option>{Object.entries(CANAIS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </label>
        <span className="grow" />
        {pode.criarPedido(papel) && <button onClick={abrirNovo}>+ Novo pedido</button>}
      </div>

      <div className="lsplit">
        <div className="panel lscroll">
          {!carregado && <p className="mut">Carregando…</p>}
          {carregado && !visiveis.length && <p className="empty">{lista.length ? "Nenhum pedido com esses filtros." : "Nenhum pedido ainda."}</p>}
          {carregado && visiveis.length > 0 && (
            <table className="ltable">
              <thead><tr><th>Nº</th><th>Cliente</th><th>Canal</th><th>Etapa</th><th className="num">Total</th><th>Data</th></tr></thead>
              <tbody>
                {visiveis.map((p) => (
                  <tr key={p.id} className={sel?.id === p.id ? "sel" : ""}>
                    <td><button className="link" onClick={() => { setSel(p); setNovo(false); setMsg(null); setNota(""); setRastreio(""); }}>#{p.numero}</button></td>
                    <td>{p.cliente_nome}{p.tipo_cliente === "pj" && <> <span className="badge neutro">Empresa</span></>}</td>
                    <td>{CANAIS[p.canal] ?? p.canal}</td>
                    <td><span className={`badge ${p.status === "cancelado" ? "late" : p.status === "entregue" ? "" : "soon"}`}>{STATUS_PEDIDO[p.status] ?? p.status}</span></td>
                    <td className="num">{brl(p.total_centavos)}</td>
                    <td className="mut">{dataHora(p.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {sel && (
          <aside className="panel ldetail" aria-label={`Pedido ${sel.numero}`}>
            <div><h2>Pedido #{sel.numero}</h2><span className="mut">{CANAIS[sel.canal] ?? sel.canal}{sel.canal_ref ? ` · ${sel.canal_ref}` : ""} · {dataHora(sel.created_at)}</span></div>
            <div>
              <strong>{sel.cliente_nome}</strong>{sel.cliente_documento && <span className="mut"> · {sel.cliente_documento}</span>}
              <div className="mut">{[sel.cliente_telefone, sel.cliente_email].filter(Boolean).join(" · ")}</div>
              <div className="mut">{[sel.endereco, sel.cep, [sel.cidade, sel.uf].filter(Boolean).join("/")].filter(Boolean).join(" · ")}</div>
            </div>
            <table className="ltable">
              <tbody>
                {itens.map((i) => <tr key={i.id}><td>{i.quantidade} × {i.nome}</td><td className="num">{brl(i.quantidade * i.preco_centavos)}</td></tr>)}
                <tr><td className="mut">Frete</td><td className="num">{brl(sel.frete_centavos)}</td></tr>
                {sel.desconto_centavos > 0 && <tr><td className="mut">Desconto</td><td className="num">− {brl(sel.desconto_centavos)}</td></tr>}
                <tr><td><b>Total</b></td><td className="num"><b>{brl(sel.total_centavos)}</b></td></tr>
              </tbody>
            </table>
            {sel.observacao && <p className="mut">Obs.: {sel.observacao}</p>}
            {sel.rastreio && <p>Rastreio: <b>{sel.rastreio}</b></p>}

            {(prox || podeCancelar(sel.status, papel)) && (
              <>
                {prox === "enviado" && <label className="f">Código de rastreio, opcional<input value={rastreio} maxLength={60} onChange={(e) => setRastreio(e.target.value)} /></label>}
                <label className="f">Observação, opcional<input value={nota} maxLength={500} onChange={(e) => setNota(e.target.value)} /></label>
                <div className="actions">
                  {prox && <button disabled={busy} onClick={() => mudar(prox)}>Marcar como {STATUS_PEDIDO[prox].toLowerCase()}</button>}
                  {podeCancelar(sel.status, papel) && <button className="ghost" disabled={busy} onClick={() => mudar("cancelado")}>Cancelar pedido</button>}
                </div>
              </>
            )}
            {!prox && !podeCancelar(sel.status, papel) && !["entregue", "cancelado"].includes(sel.status) && <p className="mut">A próxima etapa cabe a outra função da equipe.</p>}

            <div>
              <h3 style={{ margin: "4px 0 8px", fontSize: 14 }}>Histórico</h3>
              <ul className="lsteps">
                {eventos.map((e) => <li key={e.id}><span>{STATUS_PEDIDO[e.status] ?? e.status}{e.nota ? <span className="mut"> · {e.nota}</span> : null}</span><span className="mut">{dataHora(e.created_at)}</span></li>)}
              </ul>
            </div>
          </aside>
        )}
      </div>
    </>
  );
}
