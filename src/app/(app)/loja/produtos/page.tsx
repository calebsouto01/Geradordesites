"use client";
import { useCallback, useEffect, useState } from "react";
import { useLoja } from "@/lib/loja/useLoja";
import { uploadImage } from "@/lib/client/upload";
import { deGramas, paraGramas, pesoTexto, brl, deCentavos, mensagemErro, paraCentavos, pode, type Produto } from "@/lib/loja/types";

const CAMPOS = "id, sku, nome, descricao, foto_url, preco_centavos, preco_cnpj_centavos, peso_g, estoque, estoque_minimo, sob_encomenda, ativo";
const vazio = { foto: "", nome: "", sku: "", descricao: "", preco: "", precoCnpj: "", peso: "", minimo: "0", estoqueInicial: "0", sobEncomenda: false, ativo: true };
type Form = typeof vazio;

export default function Produtos() {
  const { supabase, donoId, papel, pronto, erro } = useLoja();
  const [lista, setLista] = useState<Produto[]>([]);
  const [carregado, setCarregado] = useState(false);
  const [busca, setBusca] = useState("");
  const [form, setForm] = useState<Form>(vazio);
  const [editando, setEditando] = useState<number | null>(null);
  const [aberto, setAberto] = useState(false);
  const [ajuste, setAjuste] = useState<Record<number, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.from("loja_produtos").select(CAMPOS).order("nome").limit(1000);
    if (error) setMsg({ ok: false, text: "Não foi possível carregar os produtos. Atualize a página." });
    setLista((data as Produto[]) ?? []);
    setCarregado(true);
  }, [supabase]);
  useEffect(() => { if (pronto) carregar(); }, [pronto, carregar]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => { setForm((f) => ({ ...f, [k]: v })); setMsg(null); };
  const podeEditar = pode.produtos(papel);

  function novo() { setForm(vazio); setEditando(null); setAberto(true); setMsg(null); }
  function editar(p: Produto) {
    setForm({ foto: p.foto_url ?? "", nome: p.nome, sku: p.sku ?? "", descricao: p.descricao ?? "", preco: deCentavos(p.preco_centavos), precoCnpj: deCentavos(p.preco_cnpj_centavos), peso: deGramas(p.peso_g), minimo: String(p.estoque_minimo), estoqueInicial: "0", sobEncomenda: p.sob_encomenda, ativo: p.ativo });
    setEditando(p.id); setAberto(true); setMsg(null);
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const preco = paraCentavos(form.preco);
    const precoCnpj = form.precoCnpj.trim() ? paraCentavos(form.precoCnpj) : null;
    const pesoG = form.peso.trim() ? paraGramas(form.peso) : null;
    const minimo = Number.parseInt(form.minimo || "0", 10);
    const inicial = Number.parseInt(form.estoqueInicial || "0", 10);
    if (!form.nome.trim()) return setMsg({ ok: false, text: "Informe o nome do produto." });
    if (preco === null) return setMsg({ ok: false, text: "Informe um preço válido. Ex.: 49,90" });
    if (form.precoCnpj.trim() && precoCnpj === null) return setMsg({ ok: false, text: "O preço para empresas está inválido." });
    if (form.peso.trim() && pesoG === null) return setMsg({ ok: false, text: "O peso está inválido. Informe em quilos. Ex.: 1,5" });
    if (!Number.isInteger(minimo) || minimo < 0 || !Number.isInteger(inicial) || inicial < 0) return setMsg({ ok: false, text: "Confira as quantidades." });
    setBusy(true); setMsg(null);
    const row = {
      sku: form.sku.trim() || null, foto_url: form.foto || null, nome: form.nome.trim(), descricao: form.descricao.trim() || null, preco_centavos: preco, preco_cnpj_centavos: precoCnpj, peso_g: pesoG,
      estoque_minimo: minimo, sob_encomenda: form.sobEncomenda, ativo: form.ativo,
    };
    if (editando) {
      const { error } = await supabase.from("loja_produtos").update(row).eq("id", editando);
      if (error) { setBusy(false); return setMsg({ ok: false, text: mensagemErro(error.message) }); }
    } else {
      const { data, error } = await supabase.from("loja_produtos").insert({ ...row, dono_id: donoId }).select("id").single();
      if (error) { setBusy(false); return setMsg({ ok: false, text: mensagemErro(error.message) }); }
      if (inicial > 0 && data) await supabase.rpc("loja_ajustar_estoque", { p_produto: data.id, p_delta: inicial, p_motivo: "Estoque inicial" });
    }
    setBusy(false); setAberto(false); setEditando(null); setForm(vazio);
    setMsg({ ok: true, text: "Produto salvo." });
    await carregar();
  }

  const [enviando, setEnviando] = useState(false);
  async function enviarFoto(file: File | undefined) {
    if (!file) return;
    setEnviando(true); setMsg(null);
    const r = await uploadImage(file, "foto");
    setEnviando(false);
    if (r.error || !r.url) return setMsg({ ok: false, text: r.error ?? "Não foi possível enviar a foto." });
    set("foto", r.url);
  }

  async function ajustar(p: Produto, sinal: 1 | -1) {
    const n = Number.parseInt(ajuste[p.id] ?? "", 10);
    if (!Number.isInteger(n) || n <= 0) return setMsg({ ok: false, text: "Informe a quantidade a somar ou retirar." });
    setBusy(true); setMsg(null);
    const { error } = await supabase.rpc("loja_ajustar_estoque", { p_produto: p.id, p_delta: sinal * n, p_motivo: sinal > 0 ? "Entrada manual" : "Saída manual" });
    setBusy(false);
    if (error) return setMsg({ ok: false, text: mensagemErro(error.message) });
    setAjuste((a) => ({ ...a, [p.id]: "" }));
    setMsg({ ok: true, text: `Estoque de ${p.nome} atualizado.` });
    await carregar();
  }

  async function excluir(p: Produto) {
    if (!confirm(`Excluir "${p.nome}"? Os pedidos antigos continuam guardados. Se preferir, apenas desative o produto.`)) return;
    const { error } = await supabase.from("loja_produtos").delete().eq("id", p.id);
    if (error) return setMsg({ ok: false, text: mensagemErro(error.message) });
    await carregar();
  }

  const q = busca.trim().toLowerCase();
  const visiveis = lista.filter((p) => !q || p.nome.toLowerCase().includes(q) || (p.sku ?? "").toLowerCase().includes(q));

  return (
    <>
      <div className="pagehead">
        <h1>Produtos e estoque</h1>
        <span className="mut">Cadastro único: o que for cadastrado aqui vale para todos os canais.</span>
      </div>
      {erro && <p className="err" role="alert">Não foi possível carregar sua loja. Atualize a página.</p>}
      {msg && <p className={msg.ok ? "okmsg" : "err"} role="status">{msg.text}</p>}

      {aberto && (
        <form className="panel fgrid" onSubmit={salvar} style={{ marginBottom: 18 }}>
          <div className="f wide">Foto do produto (opcional)
            <span style={{ display: "flex", gap: 12, alignItems: "center" }}>
              {form.foto && <img src={form.foto} alt="" width={72} height={72} style={{ objectFit: "cover", borderRadius: 10, border: "1px solid var(--line)" }} />}
              <input type="file" accept="image/png,image/jpeg,image/webp" disabled={enviando} onChange={(e) => enviarFoto(e.target.files?.[0])} />
              {form.foto && <button type="button" className="ghost sm" onClick={() => set("foto", "")}>Remover foto</button>}
              {enviando && <span className="mut">Enviando…</span>}
            </span>
          </div>
          <label className="f wide">Nome do produto<input value={form.nome} maxLength={160} onChange={(e) => set("nome", e.target.value)} required /></label>
          <label className="f">Código (SKU), opcional<input value={form.sku} maxLength={60} onChange={(e) => set("sku", e.target.value)} /></label>
          <label className="f">Preço (R$)<input value={form.preco} inputMode="decimal" onChange={(e) => set("preco", e.target.value)} placeholder="49,90" required /></label>
          <label className="f">Peso por unidade (kg), opcional<input value={form.peso} inputMode="decimal" onChange={(e) => set("peso", e.target.value)} placeholder="Ex.: 1,5 (usado no frete por peso)" /></label>
          <label className="f">Preço para empresas (R$), opcional<input value={form.precoCnpj} inputMode="decimal" onChange={(e) => set("precoCnpj", e.target.value)} placeholder="Deixe vazio para usar o mesmo preço" /></label>
          <label className="f">Aviso de estoque baixo a partir de<input value={form.minimo} inputMode="numeric" onChange={(e) => set("minimo", e.target.value)} /></label>
          {!editando && <label className="f">Estoque inicial<input value={form.estoqueInicial} inputMode="numeric" onChange={(e) => set("estoqueInicial", e.target.value)} /></label>}
          <label className="f wide">Descrição<textarea rows={3} maxLength={4000} value={form.descricao} onChange={(e) => set("descricao", e.target.value)} /></label>
          <label className="f"><span><input type="checkbox" checked={form.sobEncomenda} onChange={(e) => set("sobEncomenda", e.target.checked)} style={{ width: "auto", marginRight: 8 }} />Produzido sob encomenda (não controla estoque)</span></label>
          <label className="f"><span><input type="checkbox" checked={form.ativo} onChange={(e) => set("ativo", e.target.checked)} style={{ width: "auto", marginRight: 8 }} />Ativo para venda</span></label>
          <div className="wide actions">
            <button type="submit" disabled={busy}>{busy ? "Salvando…" : "Salvar produto"}</button>
            <button type="button" className="ghost" onClick={() => { setAberto(false); setMsg(null); }}>Cancelar</button>
          </div>
        </form>
      )}

      <div className="lbar">
        <label className="f grow">Buscar<input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome ou código" /></label>
        {podeEditar && <button onClick={novo}>+ Novo produto</button>}
      </div>

      <div className="panel lscroll">
        {!carregado && <p className="mut">Carregando…</p>}
        {carregado && !visiveis.length && <p className="empty">{lista.length ? "Nenhum produto encontrado." : podeEditar ? "Nenhum produto cadastrado. Clique em “Novo produto” para começar." : "Nenhum produto cadastrado."}</p>}
        {carregado && visiveis.length > 0 && (
          <table className="ltable">
            <thead><tr><th>Produto</th><th className="num">Preço</th><th className="num">Empresas</th><th className="num">Peso</th><th className="num">Estoque</th><th>Ajustar estoque</th><th /></tr></thead>
            <tbody>
              {visiveis.map((p) => (
                <tr key={p.id}>
                  <td>
                    <strong>{p.nome}</strong>
                    <div className="mut">{p.sku ? `${p.sku} · ` : ""}{!p.ativo && <span className="badge late">Inativo</span>} {p.sob_encomenda && <span className="badge neutro">Sob encomenda</span>}</div>
                  </td>
                  <td className="num">{brl(p.preco_centavos)}</td>
                  <td className="num">{p.preco_cnpj_centavos === null ? "—" : brl(p.preco_cnpj_centavos)}</td>
                  <td className="num">{pesoTexto(p.peso_g)}</td>
                  <td className={`num ${!p.sob_encomenda && p.estoque <= p.estoque_minimo ? "lbad" : ""}`}>{p.sob_encomenda ? "—" : p.estoque}</td>
                  <td>
                    {!p.sob_encomenda && pode.estoque(papel) && (
                      <span style={{ display: "inline-flex", gap: 6 }}>
                        <input style={{ width: 70 }} inputMode="numeric" aria-label={`Quantidade para ${p.nome}`} value={ajuste[p.id] ?? ""} onChange={(e) => setAjuste({ ...ajuste, [p.id]: e.target.value })} />
                        <button className="sm" disabled={busy} onClick={() => ajustar(p, 1)} title="Somar ao estoque">+</button>
                        <button className="sm ghost" disabled={busy} onClick={() => ajustar(p, -1)} title="Retirar do estoque">−</button>
                      </span>
                    )}
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    {podeEditar && <button className="sm ghost" onClick={() => editar(p)}>Editar</button>}{" "}
                    {pode.excluirProduto(papel) && <button className="sm ghost" onClick={() => excluir(p)}>Excluir</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
