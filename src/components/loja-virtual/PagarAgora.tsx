"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

// "Pagar agora" no acompanhamento do pedido, e atualização da situação depois do pagamento.
export default function PagarAgora({ slug, token }: { slug: string; token: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState("");
  async function pagar() {
    setBusy(true); setErro("");
    const res = await fetch("/api/loja/pagar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug, token }) }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    if (res?.ok && j.url) { window.location.href = j.url; return; }
    setBusy(false); setErro(j.error ?? "Não foi possível abrir o pagamento agora. Tente de novo.");
  }
  return (
    <div className="lv-aviso">
      <b>Pagar online</b>
      <p style={{ margin: "6px 0 10px" }}>Pague com Pix, cartão ou boleto pelo Mercado Pago. A confirmação chega aqui em instantes.</p>
      {erro && <p className="lv-erro" role="alert">{erro}</p>}
      <span style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" className="lv-btn" onClick={pagar} disabled={busy}>{busy ? "Abrindo…" : "Pagar agora"}</button>
        <button type="button" className="lv-btn lv-sec" onClick={() => router.refresh()}>Já paguei: atualizar situação</button>
      </span>
    </div>
  );
}
