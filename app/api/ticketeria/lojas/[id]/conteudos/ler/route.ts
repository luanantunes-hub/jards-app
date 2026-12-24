// POST /api/ticketeria/lojas/{id}/conteudos/ler { frase } → { ficha } ou { nada: true }: o cadastro que a frase descreve.
// POST … { texto, singular, campos } → { itens }: os itens de um texto colado, só com o que está escrito nele.
// As duas pela IA (lib/ticketeria/conteudos-ia.ts), que devolve também { desligada: true }, { teto: true } ou { aviso }. Não grava nada. Quem pede precisa EDITAR a Ticketeria.

import { type NextRequest } from "next/server";
import { autorizarLoja, resposta } from "@/lib/ticketeria/pagamento/autorizar-loja";
import { fichaPorIA, itensPorIA, type FalhaDaIA } from "@/lib/ticketeria/conteudos-ia";
import { lerCampos } from "@/lib/ticketeria/conteudos";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const falha = (r: FalhaDaIA) => resposta(r.motivo === "teto" ? { teto: true } : r.motivo === "desligada" ? { desligada: true } : { aviso: "Não deu agora. Tente de novo." });

export async function POST(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const a = await autorizarLoja(rota, { chave: "conteudos-ia", max: 20 });
  if (a.erro) return a.erro.status === 429 ? resposta({ aviso: "Muitos pedidos seguidos. Espere um minuto." }) : a.erro;
  const corpo = (await req.json().catch(() => null)) as { frase?: unknown; texto?: unknown; singular?: unknown; campos?: unknown } | null;
  if (typeof corpo?.texto === "string" && corpo.texto.trim()) {
    const r = await itensPorIA(a.loja.organization_id, { texto: corpo.texto.trim().slice(0, 12000), singular: typeof corpo.singular === "string" ? corpo.singular.slice(0, 60) : "item", campos: lerCampos(corpo.campos) });
    return r.tipo === "itens" ? resposta({ itens: r.itens }) : falha(r);
  }
  const frase = typeof corpo?.frase === "string" ? corpo.frase.trim().slice(0, 600) : "";
  if (!frase) return resposta({ error: "frase_vazia" }, 400);
  const r = await fichaPorIA(a.loja.organization_id, frase);
  return r.tipo === "ficha" ? resposta({ ficha: r.ficha }) : r.tipo === "nada" ? resposta({ nada: true }) : falha(r);
}
