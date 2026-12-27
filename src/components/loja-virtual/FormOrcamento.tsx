"use client";
import { useState } from "react";

// Orçamento: monta a mensagem e abre o WhatsApp da fábrica. Nada é enviado sem o cliente confirmar lá.
export default function FormOrcamento({ whatsapp, empresa }: { whatsapp: string; empresa: string }) {
  const [f, setF] = useState({ nome: "", empresa: "", cidade: "", quantidade: "", mensagem: "" });
  const [erro, setErro] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => { setF({ ...f, [k]: e.target.value }); setErro(""); };
  const fone = whatsapp.replace(/\D/g, "");
  function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!f.nome.trim() || !f.cidade.trim()) return setErro("Informe seu nome e sua cidade.");
    const linhas = [`Olá, ${empresa}! Gostaria de um orçamento.`, `Nome: ${f.nome.trim()}`, f.empresa.trim() && `Empresa: ${f.empresa.trim()}`, `Cidade/UF: ${f.cidade.trim()}`, f.quantidade.trim() && `Quantidade aproximada: ${f.quantidade.trim()}`, f.mensagem.trim() && `Mensagem: ${f.mensagem.trim()}`].filter(Boolean);
    window.open(`https://wa.me/${fone.length <= 11 ? "55" + fone : fone}?text=${encodeURIComponent(linhas.join("\n"))}`, "_blank", "noopener");
  }
  return (
    <form onSubmit={enviar} className="lv-form lv-orc">
      <label>Seu nome *<input value={f.nome} onChange={set("nome")} maxLength={120} required autoComplete="name" /></label>
      <label>Empresa<input value={f.empresa} onChange={set("empresa")} maxLength={120} autoComplete="organization" /></label>
      <label>Cidade – UF *<input value={f.cidade} onChange={set("cidade")} maxLength={80} required autoComplete="address-level2" /></label>
      <label>Quantidade aproximada<input value={f.quantidade} onChange={set("quantidade")} maxLength={80} /></label>
      <label className="lv-orc-larga">Mensagem<textarea value={f.mensagem} onChange={set("mensagem")} maxLength={800} rows={3} /></label>
      {erro && <p className="lv-erro" role="alert">{erro}</p>}
      <button type="submit" className="lv-btn lv-grande">Enviar pelo WhatsApp</button>
      <p className="lv-mut" style={{ margin: 0 }}>Abre o WhatsApp com a mensagem pronta. Nada é enviado sem você confirmar.</p>
    </form>
  );
}
