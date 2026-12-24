// POST /api/ticketeria/lojas/{id}/telas/propor { frase }: três jeitos de montar a tela que a pessoa descreveu, só com as peças que existem
// (lib/ticketeria/telas-proprias-ia.ts). Devolve { propostas, nao_da }, { desligada: true }, { teto: true } ou { aviso }. Não cria nada. Quem pede precisa EDITAR a Ticketeria.

import { type NextRequest } from "next/server";
import { autorizarLoja, resposta } from "@/lib/ticketeria/pagamento/autorizar-loja";
import { proporTelas } from "@/lib/ticketeria/telas-proprias-ia";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const a = await autorizarLoja(rota, { chave: "telas-ia", max: 20 });
  if (a.erro) return a.erro.status === 429 ? resposta({ aviso: "Muitos pedidos seguidos. Espere um minuto." }) : a.erro;
  const corpo = (await req.json().catch(() => null)) as { frase?: unknown } | null;
  const frase = typeof corpo?.frase === "string" ? corpo.frase.trim().slice(0, 600) : "";
  if (!frase) return resposta({ error: "frase_vazia" }, 400);
  const r = await proporTelas(a.loja.organization_id, frase);
  if (r.tipo === "propostas") return resposta({ propostas: r.propostas, nao_da: r.nao_da });
  if (r.motivo === "teto") return resposta({ teto: true });
  return resposta(r.motivo === "desligada" ? { desligada: true } : { aviso: "Não deu agora. Tente de novo." });
}
