"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { brl } from "@/lib/loja/types";
import Link from "next/link";
import { salvarPedido, type ProdutoVitrine, type Vitrine } from "@/lib/loja/publico";

type Carrinho = Record<number, number>;
const vazio = { nome: "", email: "", telefone: "", documento: "", cep: "", endereco: "", cidade: "", uf: "" };

export default function VitrineCliente({ slug, vitrine }: { slug: string; vitrine: Vitrine }) {
  const router = useRouter();
  const chave = `lv-carrinho-${slug}`;
  const [carrinho, setCarrinho] = useState<Carrinho>({});
  const [pronto, setPronto] = useState(false);
  const [aberto, setAberto] = useState(false);
  const [etapa, setEtapa] = useState<"carrinho" | "dados">("carrinho");
  const [qtd, setQtd] = useState<Record<number, number>>({});
  const [detalhe, setDetalhe] = useState<ProdutoVitrine | null>(null);
  const [cliente, setCliente] = useState(vazio);
  const [robo, setRobo] = useState("");
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState("");
  const [adicionado, setAdicionado] = useState<string | null>(null); // aviso "adicionado ao carrinho" no topo da gaveta

  const porId = useMemo(() => new Map(vitrine.produtos.map((p) => [p.id, p])), [vitrine.produtos]);

  // O carrinho fica no aparelho; produtos que saíram da loja ou passaram do estoque são ajustados.
  useEffect(() => {
    try {
      const salvo = JSON.parse(localStorage.getItem(chave) ?? "{}") as Carrinho;
      const ok: Carrinho = {};
      for (const [id, q] of Object.entries(salvo)) { const p = porId.get(Number(id)); if (p && Number.isInteger(q) && q > 0) ok[p.id] = Math.min(q, p.maximo); }
      setCarrinho(ok);
    } catch { /* sem memória local */ }
    setPronto(true);
  }, [chave, porId]);
  useEffect(() => { if (pronto) try { localStorage.setItem(chave, JSON.stringify(carrinho)); } catch { /* sem memória local */ } }, [carrinho, chave, pronto]);

  const linhas = Object.entries(carrinho).map(([id, q]) => ({ p: porId.get(Number(id))!, q })).filter((l) => l.p);
  const itensTotal = linhas.reduce((s, l) => s + l.q, 0);
  const subtotal = linhas.reduce((s, l) => s + l.p.preco_centavos * l.q, 0);
  // Frete e promoção vêm da cotação por CEP (feita no servidor); sem CEP ainda, só o valor dos produtos.
  const [cot, setCot] = useState<{ frete_centavos: number; desconto_centavos: number; prazo_dias: number | null; regra: string; subtotal_centavos: number } | null>(null);
  const [cotando, setCotando] = useState(false);
  const [cotErro, setCotErro] = useState("");
  const chaveCarrinho = JSON.stringify(linhas.map((l) => [l.p.id, l.q]));
  const cepLimpo = cliente.cep.replace(/\D/g, "");
  useEffect(() => {
    setCot(null); setCotErro("");
    if (cepLimpo.length !== 8 || !linhas.length) return;
    let vivo = true; setCotando(true);
    const t = setTimeout(async () => {
      const res = await fetch("/api/loja/frete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug, cep: cepLimpo, itens: linhas.map((l) => ({ produto_id: l.p.id, quantidade: l.q })) }) }).catch(() => null);
      const j = res ? await res.json().catch(() => ({})) : {};
      if (!vivo) return;
      setCotando(false);
      if (!res || !res.ok || !j.cotacao) return setCotErro(j.error ?? "Não foi possível calcular o frete. Tente de novo.");
      setCot(j.cotacao);
      setCliente((c) => ({ ...c, cidade: j.endereco.cidade || c.cidade, uf: j.endereco.uf || c.uf, endereco: c.endereco || [j.endereco.logradouro, j.endereco.bairro].filter(Boolean).join(", ") }));
    }, 400);
    return () => { vivo = false; clearTimeout(t); setCotando(false); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cepLimpo, chaveCarrinho, slug]);
  const frete = cot?.frete_centavos ?? 0;
  const desconto = cot?.desconto_centavos ?? 0;
  const total = subtotal + frete - desconto;

  // Vindo do site da empresa (?produto=ID): abre direto os detalhes do produto.
  useEffect(() => {
    const id = Number(new URLSearchParams(window.location.search).get("produto"));
    const p = id ? vitrine.produtos.find((x) => x.id === id) : null;
    if (p) setDetalhe(p);
  }, [vitrine.produtos]);

  // Gaveta aberta: Esc fecha e a página atrás não rola.
  useEffect(() => {
    if (!aberto) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("keydown", esc);
    const antes = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", esc); document.body.style.overflow = antes; };
  }, [aberto]);

  const escolhido = (p: ProdutoVitrine) => qtd[p.id] ?? 1;
  function adicionar(p: ProdutoVitrine) {
    setCarrinho((c) => ({ ...c, [p.id]: Math.min((c[p.id] ?? 0) + escolhido(p), p.maximo) }));
    setQtd((q) => ({ ...q, [p.id]: 1 }));
    setAdicionado(p.nome); setAberto(true); setEtapa("carrinho"); setDetalhe(null);
  }
  const mudar = (p: ProdutoVitrine, q: number) => setCarrinho((c) => { const n = { ...c }; if (q <= 0) delete n[p.id]; else n[p.id] = Math.min(q, p.maximo); return n; });

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    if (!linhas.length) return setErro("Seu carrinho está vazio.");
    setBusy(true);
    const res = await fetch("/api/loja/pedido", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug, cliente, website: robo, itens: linhas.map((l) => ({ produto_id: l.p.id, quantidade: l.q })) }),
    }).catch(() => null);
    const json = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (!res || !res.ok || !json.token) return setErro(json.error ?? "Não foi possível enviar o pedido. Verifique a conexão e tente de novo.");
    try { localStorage.removeItem(chave); } catch { /* sem memória local */ }
    if (json.numero) salvarPedido(slug, { token: json.token, numero: json.numero });
    if (json.pagar_url) { window.location.href = json.pagar_url; return; } // segue para o pagamento no Mercado Pago
    router.push(`/online/${slug}/pedido/${json.token}`);
  }

  const set = (k: keyof typeof vazio) => (e: { target: { value: string } }) => { setCliente((c) => ({ ...c, [k]: k === "uf" ? e.target.value.toUpperCase() : e.target.value })); setErro(""); };

  return (
    <>
      <header className="lv-topo">
        {vitrine.site_ativo ? <Link href={`/empresa/${slug}`} className="lv-marca" title="Voltar ao site da empresa">{vitrine.nome}</Link> : <span className="lv-marca">{vitrine.nome}</span>}
        <nav className="lv-nav">
          {vitrine.site_ativo && <Link href={`/empresa/${slug}`} className="lv-link lv-semsub">Início</Link>}
          <Link href={`/online/${slug}/consultar`} className="lv-link">Consultar pedido</Link>
        </nav>
        <button type="button" className="lv-carrinhobtn" onClick={() => { setAdicionado(null); setAberto(true); setEtapa("carrinho"); }} aria-label={`Abrir carrinho, ${itensTotal} itens`}>
          Carrinho <span className="lv-badge">{itensTotal}</span>
        </button>
      </header>

      <main className="lv-wrap">
        <section className="lv-hero">
          <h1>{vitrine.nome}</h1>
          {vitrine.descricao && <p>{vitrine.descricao}</p>}
        </section>

        {!vitrine.produtos.length && <p className="lv-vazio">Nenhum produto disponível no momento.</p>}
        <div className="lv-grade">
          {vitrine.produtos.map((p) => (
            <article key={p.id} className="lv-produto">
              <button type="button" className="lv-foto" onClick={() => setDetalhe(p)} aria-label={`Ver detalhes de ${p.nome}`}>
                {p.foto_url ? <img src={p.foto_url} alt={p.nome} loading="lazy" /> : <span className="lv-semfoto" aria-hidden>▤</span>}
              </button>
              <div className="lv-info">
                <h2>{p.nome}</h2>
                {p.sob_encomenda && <span className="lv-tag">Sob encomenda</span>}
                <b className="lv-preco">{brl(p.preco_centavos)}</b>
                <div className="lv-linha">
                  <input className="lv-qtd" type="number" min={1} max={p.maximo} value={escolhido(p)} onChange={(e) => setQtd({ ...qtd, [p.id]: Math.max(1, Math.min(p.maximo, Number(e.target.value) || 1)) })} aria-label={`Quantidade de ${p.nome}`} />
                  <button type="button" className="lv-btn" onClick={() => adicionar(p)}>Adicionar</button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </main>

      {detalhe && (
        <div className="lv-fundo" onClick={() => setDetalhe(null)} role="presentation">
          <div className="lv-modal" role="dialog" aria-modal="true" aria-label={detalhe.nome} onClick={(e) => e.stopPropagation()}>
            {detalhe.foto_url && <img src={detalhe.foto_url} alt={detalhe.nome} className="lv-modalfoto" />}
            <h2>{detalhe.nome}</h2>
            {detalhe.sob_encomenda && <span className="lv-tag">Sob encomenda: a fábrica confirma o prazo com você</span>}
            <b className="lv-preco">{brl(detalhe.preco_centavos)}</b>
            {detalhe.descricao && <p style={{ whiteSpace: "pre-wrap" }}>{detalhe.descricao}</p>}
            <div className="lv-linha">
              <input className="lv-qtd" type="number" min={1} max={detalhe.maximo} value={escolhido(detalhe)} onChange={(e) => setQtd({ ...qtd, [detalhe.id]: Math.max(1, Math.min(detalhe.maximo, Number(e.target.value) || 1)) })} aria-label="Quantidade" />
              <button type="button" className="lv-btn" onClick={() => adicionar(detalhe)}>Adicionar ao carrinho</button>
              <button type="button" className="lv-btn lv-sec" onClick={() => setDetalhe(null)}>Fechar</button>
            </div>
          </div>
        </div>
      )}

      {aberto && (
        <div className="lv-fundo lv-lado" onClick={() => setAberto(false)} role="presentation">
          <aside className="lv-gaveta" data-etapa={etapa} role="dialog" aria-modal="true" aria-label="Carrinho" onClick={(e) => e.stopPropagation()}>
            <div className="lv-gtopo"><h2>{etapa === "carrinho" ? "Seu carrinho" : "Seus dados e entrega"}</h2><button type="button" className="lv-x" onClick={() => setAberto(false)} aria-label="Fechar carrinho">✕</button></div>

            {etapa === "carrinho" && (
              <>
                {adicionado && <p className="lv-adicionado" role="status"><span aria-hidden>✓</span><span><b>{adicionado}</b> foi adicionado ao carrinho</span></p>}
                {!linhas.length && <><p className="lv-vazio">Seu carrinho está vazio.</p><button type="button" className="lv-btn lv-grande" onClick={() => setAberto(false)}>Ver produtos</button></>}
                <ul className="lv-itens">
                  {linhas.map(({ p, q }) => (
                    <li key={p.id}>
                      <span className="lv-ifoto" aria-hidden>{p.foto_url ? <img src={p.foto_url} alt="" /> : "▤"}</span>
                      <span className="lv-iname">{p.nome}<small>{brl(p.preco_centavos)} cada</small><button type="button" className="lv-remover" onClick={() => mudar(p, 0)}>Remover</button></span>
                      <span className="lv-stepper">
                        <button type="button" onClick={() => mudar(p, q - 1)} aria-label={`Diminuir ${p.nome}`}>−</button>
                        <b>{q}</b>
                        <button type="button" onClick={() => mudar(p, q + 1)} disabled={q >= p.maximo} aria-label={`Aumentar ${p.nome}`}>+</button>
                      </span>
                      <span className="lv-num">{brl(p.preco_centavos * q)}</span>
                    </li>
                  ))}
                </ul>
                {linhas.length > 0 && (
                  <div className="lv-resumo">
                    <p><span>Produtos</span><span>{brl(subtotal)}</span></p>
                    <p className="lv-mut">O frete é calculado pelo seu CEP na próxima etapa.</p>
                    <p className="lv-total"><span>Subtotal</span><span>{brl(subtotal)}</span></p>
                    <button type="button" className="lv-btn lv-grande" onClick={() => setEtapa("dados")}>Finalizar compra</button>
                    <button type="button" className="lv-btn lv-sec lv-grande" onClick={() => setAberto(false)}>Continuar comprando</button>
                  </div>
                )}
              </>
            )}

            {etapa === "dados" && (
              <form onSubmit={enviar} className="lv-form">
                <label>Nome completo<input value={cliente.nome} onChange={set("nome")} maxLength={160} required autoComplete="name" /></label>
                <div className="lv-duas">
                  <label>Telefone / WhatsApp<input value={cliente.telefone} onChange={set("telefone")} maxLength={30} inputMode="tel" autoComplete="tel" /></label>
                  <label>E-mail<input type="email" value={cliente.email} onChange={set("email")} maxLength={160} autoComplete="email" /></label>
                </div>
                <label>CPF ou CNPJ (opcional)<input value={cliente.documento} onChange={set("documento")} maxLength={20} inputMode="numeric" /></label>
                <div className="lv-duas">
                  <label>CEP<input value={cliente.cep} onChange={set("cep")} maxLength={9} inputMode="numeric" autoComplete="postal-code" required /></label>
                  <label>Cidade<input value={cliente.cidade} onChange={set("cidade")} maxLength={80} autoComplete="address-level2" required /></label>
                </div>
                <div className="lv-duas lv-uf">
                  <label>Endereço (rua, número, bairro)<input value={cliente.endereco} onChange={set("endereco")} maxLength={240} autoComplete="street-address" required /></label>
                  <label>UF<input value={cliente.uf} onChange={set("uf")} maxLength={2} autoComplete="address-level1" required /></label>
                </div>
                <input className="lv-isca" tabIndex={-1} autoComplete="off" aria-hidden="true" value={robo} onChange={(e) => setRobo(e.target.value)} />
                <div className="lv-resumo">
                  <p><span>Produtos</span><span>{brl(subtotal)}</span></p>
                  {cotando && <p className="lv-mut">Calculando o frete…</p>}
                  {cotErro && <p className="lv-erro" role="alert">{cotErro}</p>}
                  {cot && <p><span>Frete{cot.prazo_dias ? ` (prazo ${cot.prazo_dias} dias)` : ""}</span><span>{frete ? brl(frete) : "Grátis"}</span></p>}
                  {cot && desconto > 0 && <p className="lv-ok"><span>Desconto da sua região</span><span>− {brl(desconto)}</span></p>}
                  {!cot && !cotando && !cotErro && <p className="lv-mut">Informe o CEP para calcular o frete.</p>}
                  <p className="lv-total"><span>Total ({itensTotal} {itensTotal === 1 ? "item" : "itens"})</span><span>{cot ? brl(total) : "—"}</span></p>
                  <p className="lv-mut">{vitrine.pagamento_online ? "Depois de enviar, você será levado ao Mercado Pago para pagar (Pix, cartão ou boleto)." : "Você recebe as instruções de pagamento logo após enviar o pedido."}</p>
                  {erro && <p className="lv-erro" role="alert">{erro}</p>}
                  <button type="submit" className="lv-btn lv-grande" disabled={busy || cotando || !cot}>{busy ? "Enviando…" : "Enviar pedido"}</button>
                  <button type="button" className="lv-btn lv-sec" onClick={() => setEtapa("carrinho")}>Voltar ao carrinho</button>
                </div>
              </form>
            )}
          </aside>
        </div>
      )}
    </>
  );
}
