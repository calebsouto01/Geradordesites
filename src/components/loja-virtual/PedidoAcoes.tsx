"use client";
import { useEffect, useState } from "react";
import { salvarPedido } from "@/lib/loja/publico";

// Guarda o pedido neste aparelho e oferece copiar o endereço do acompanhamento.
export default function PedidoAcoes({ slug, token, numero }: { slug: string; token: string; numero: number }) {
  const [ok, setOk] = useState(false);
  useEffect(() => salvarPedido(slug, { token, numero }), [slug, token, numero]);
  return (
    <button type="button" className="lv-btn lv-sec" onClick={() => navigator.clipboard?.writeText(window.location.href).then(() => setOk(true)).catch(() => {})}>
      {ok ? "Endereço copiado" : "Copiar endereço deste pedido"}
    </button>
  );
}
