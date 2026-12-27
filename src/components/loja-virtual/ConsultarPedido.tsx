"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { lerPedidosSalvos, salvarPedido, type PedidoSalvo } from "@/lib/loja/publico";
import { dataHora } from "@/lib/loja/types";

export default function ConsultarPedido({ slug, loja }: { slug: string; loja: string }) {
  const router = useRouter();
  const [numero, setNumero] = useState("");
  const [contato, setContato] = useState("");
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState("");
  const [salvos, setSalvos] = useState<PedidoSalvo[]>([]);
  useEffect(() => setSalvos(lerPedidosSalvos(slug)), [slug]);

  async function buscar(e: React.FormEvent) {
    e.preventDefault();
    setErro(""); setBusy(true);
    const res = await fetch("/api/loja/consultar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug, numero, contato }) }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (!res || !res.ok || !j.token) return setErro(j.error ?? "Não foi possível consultar. Verifique a conexão e tente de novo.");
    salvarPedido(slug, { token: j.token, numero: j.numero });
    router.push(`/online/${slug}/pedido/${j.token}`);
  }

  return (
    <main className="lv-wrap lv-estreito">
      <header className="lv-topo"><Link href={`/online/${slug}`} className="lv-marca">{loja}</Link></header>
      <section className="lv-card">
        <h1>Consultar pedido</h1>
        <p className="lv-mut">Informe o número do pedido e o telefone ou e-mail que você usou na compra.</p>
        <form onSubmit={buscar} className="lv-form">
          <label>Número do pedido<input value={numero} onChange={(e) => { setNumero(e.target.value.replace(/\D/g, "")); setErro(""); }} inputMode="numeric" maxLength={9} placeholder="Ex.: 12" required /></label>
          <label>Telefone ou e-mail usado na compra<input value={contato} onChange={(e) => { setContato(e.target.value); setErro(""); }} maxLength={160} placeholder="(11) 90000-0000 ou nome@email.com" autoComplete="tel" required /></label>
          {erro && <p className="lv-erro" role="alert">{erro}</p>}
          <button type="submit" className="lv-btn lv-grande" disabled={busy}>{busy ? "Consultando…" : "Consultar"}</button>
        </form>
      </section>
      {salvos.length > 0 && (
        <section className="lv-card" style={{ marginTop: 14 }}>
          <h2 style={{ fontSize: 18 }}>Pedidos feitos neste aparelho</h2>
          <ul className="lv-itens">
            {salvos.map((p) => (
              <li key={p.token} style={{ gridTemplateColumns: "1fr auto" }}>
                <span className="lv-iname">Pedido #{p.numero}<small>{dataHora(p.em)}</small></span>
                <Link href={`/online/${slug}/pedido/${p.token}`} className="lv-btn lv-sec">Abrir</Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p><Link href={`/online/${slug}`} className="lv-link">← Voltar à loja</Link></p>
    </main>
  );
}
