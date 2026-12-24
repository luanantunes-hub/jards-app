// /api/ticketeria/lojas/{id}/jeito: o jeito de falar da casa (lib/ticketeria/jeito-da-casa.ts). POST { textos } lê o jeito nos textos colados, guarda e devolve { jeito, soContado? }
// (soContado: a IA não leu, vale o que o código contou). PUT { jeito } guarda o que a pessoa corrigiu. Vale para a casa inteira. Quem pede precisa EDITAR a Ticketeria.

import { type NextRequest } from "next/server";
import { aprenderJeito } from "@/lib/ticketeria/divulgar-ia";
import { gravarJeitoDaCasa } from "@/lib/ticketeria/divulgar-servidor";
import { lerExemplos, lerJeito } from "@/lib/ticketeria/jeito-da-casa";
import { autorizarLoja, resposta } from "@/lib/ticketeria/pagamento/autorizar-loja";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
type Rota = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, rota: Rota) {
  const a = await autorizarLoja(rota, { chave: "jeito-ia", max: 10 });
  if (a.erro) return a.erro.status === 429 ? resposta({ aviso: "Muitos pedidos seguidos. Espere um minuto." }) : a.erro;
  const textos = lerExemplos(((await req.json().catch(() => null)) as { textos?: unknown } | null)?.textos);
  if (!textos.length) return resposta({ error: "sem_textos" }, 400);
  const r = await aprenderJeito(a.loja.organization_id, textos);
  return (await gravarJeitoDaCasa(a, r.jeito)) ? resposta({ jeito: r.jeito, ...(r.motivo ? { soContado: true } : {}), ...(r.motivo === "teto" ? { teto: true } : {}) }) : resposta({ aviso: "Não deu para guardar agora. Tente de novo." });
}

export async function PUT(req: NextRequest, rota: Rota) {
  const a = await autorizarLoja(rota, { chave: "jeito", max: 60 });
  if (a.erro) return a.erro;
  const c = (await req.json().catch(() => null)) as { jeito?: unknown } | null;
  if (!c?.jeito || typeof c.jeito !== "object") return resposta({ error: "jeito_invalido" }, 400);
  const jeito = lerJeito(c.jeito);
  return (await gravarJeitoDaCasa(a, jeito)) ? resposta({ jeito }) : resposta({ error: "falha_ao_gravar" }, 500);
}
