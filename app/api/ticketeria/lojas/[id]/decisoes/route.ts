// GET /api/ticketeria/lojas/{id}/decisoes → { decisoes, agora }: o que o Jards deixou pronto para a pessoa decidir no Início (lib/ticketeria/decisoes.ts).
// Quem pede precisa EDITAR a Ticketeria da organização (tem venda e dinheiro). Só leitura: quem grava é a tela, com a permissão da própria pessoa.

import { type NextRequest } from "next/server";
import { autorizarLoja, resposta } from "@/lib/ticketeria/pagamento/autorizar-loja";
import { createAdminClient } from "@/lib/supabase/admin";
import { decisoesDaLoja } from "@/lib/ticketeria/decisoes-servidor";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(_req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const a = await autorizarLoja(rota, { chave: "decisoes", max: 20 });
  if (a.erro) return a.erro;
  const agora = Date.now();
  try {
    return resposta({ decisoes: await decisoesDaLoja(createAdminClient(), a.loja.id, agora), agora });
  } catch (erro) {
    console.error("[ticketeria] decisões:", erro instanceof Error ? erro.message : erro);
    return resposta({ error: "falha_ao_ler" }, 500);
  }
}
