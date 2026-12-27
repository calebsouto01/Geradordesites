"use client";
import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";

// Se o link de redefinição de senha cair em qualquer página do sistema (por exemplo, quando o endereço
// de retorno não está liberado no Supabase), leva a pessoa para a tela de nova senha em vez de entrar direto.
export default function RecoverySentinel() {
  useEffect(() => {
    const { data } = createClient().auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY" && !window.location.pathname.startsWith("/login")) window.location.replace("/login?modo=nova-senha");
    });
    return () => data.subscription.unsubscribe();
  }, []);
  return null;
}
