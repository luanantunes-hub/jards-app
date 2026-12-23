// POST /api/ticketeria/lojas/{id}/cupons { frase, rascunho?, foco? }: o que a frase pede na tela de Cupons, lido pela IA quando o leitor do navegador
// (lib/ticketeria/chat-dos-cupons.ts) não deu conta. Devolve { entendido } ou { fora: true } ou { desligada: true } ou { aviso }. Não grava nada: quem
// grava é a própria tela, depois de a pessoa conferir. Quem pede precisa EDITAR a Ticketeria; os dados são lidos com o acesso da própria pessoa.

import { type NextRequest } from "next/server";
import { autorizarLoja, resposta } from "@/lib/ticketeria/pagamento/autorizar-loja";
import { lerDadosDosCupons } from "@/lib/ticketeria/cupons-dados";
import { entenderCuponsComClaude } from "@/lib/ticketeria/cupons-ia";
import { lerRascunhoRecebido } from "@/lib/ticketeria/chat-dos-cupons";
import { hojeEmBrasilia } from "@/lib/ticketeria/comecar";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const a = await autorizarLoja(rota, { chave: "cupons-ia", max: 20 });
  if (a.erro) return a.erro.status === 429 ? resposta({ aviso: "Muitos pedidos seguidos. Espere um minuto." }) : a.erro;
  let corpo: { frase?: unknown; rascunho?: unknown; foco?: unknown };
  try { corpo = (await req.json()) as typeof corpo; } catch { return resposta({ error: "corpo_invalido" }, 400); }
  const frase = typeof corpo.frase === "string" ? corpo.frase.trim().slice(0, 300) : "";
  if (!frase) return resposta({ error: "frase_vazia" }, 400);
  const dados = await lerDadosDosCupons(a.ticketeria, a.loja.organization_id);
  if (!dados) return resposta({ aviso: "Não deu agora. Tente de novo." });
  const { cupons, eventos, ingressos } = dados;
  const foco = typeof corpo.foco === "string" && cupons.some(c => c.id === corpo.foco) ? corpo.foco : null;
  const r = await entenderCuponsComClaude(a.loja.organization_id, frase, { cupons, eventos, ingressos, foco, rascunho: lerRascunhoRecebido(corpo.rascunho, { eventos, ingressos }), hoje: hojeEmBrasilia() });
  if (r.tipo === "ok") return resposta({ entendido: r.entendido });
  if (r.tipo === "fora") return resposta({ fora: true });
  if (r.motivo === "teto") return resposta({ teto: true });
  return resposta(r.motivo === "desligada" ? { desligada: true } : { aviso: "Não deu agora. Tente de novo." });
}
