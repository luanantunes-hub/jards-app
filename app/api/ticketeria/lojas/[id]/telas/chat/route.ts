// POST /api/ticketeria/lojas/{id}/telas/chat { tela, frase, nomes, montagem }: a frase que o leitor da tela não entendeu, reescrita pela IA numa das formas que a tela
// conhece (lib/ticketeria/chat-de-tela.ts). Serve a Recebimentos, Bilheteria, Lista de espera, Controle de entrada, Marketing, Espaços, Integrações, Site, às telas criadas pela pessoa e ao menu. Devolve { comando, nao_da }, { montar },
// { fora: true, nao_da }, { desligada: true }, { teto: true } ou { aviso }. Não lê pessoas nem contas, e não faz nada. Quem pede precisa EDITAR a Ticketeria.

import { type NextRequest } from "next/server";
import { COMANDOS, lerNomes } from "@/lib/ticketeria/chat-de-tela";
import { temDadoDeConta } from "@/lib/ticketeria/chat-dos-recebimentos";
import { hojeEmBrasilia } from "@/lib/ticketeria/comecar";
import { lerMontagem, telaPorId } from "@/lib/ticketeria/montagem";
import { autorizarLoja, resposta } from "@/lib/ticketeria/pagamento/autorizar-loja";
import { entenderTelaComClaude } from "@/lib/ticketeria/tela-ia";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const a = await autorizarLoja(rota, { chave: "telas-ia", max: 20 });
  if (a.erro) return a.erro.status === 429 ? resposta({ aviso: "Muitos pedidos seguidos. Espere um minuto." }) : a.erro;
  let corpo: { tela?: unknown; frase?: unknown; nomes?: unknown; montagem?: unknown };
  try { corpo = (await req.json()) as typeof corpo; } catch { return resposta({ error: "corpo_invalido" }, 400); }
  const frase = typeof corpo.frase === "string" ? corpo.frase.trim().slice(0, 600) : "";
  const tela = typeof corpo.tela === "string" && Object.hasOwn(COMANDOS, corpo.tela) ? corpo.tela : null;
  if (!tela) return resposta({ error: "tela_invalida" }, 400);
  if (!frase) return resposta({ error: "frase_vazia" }, 400);
  // Número de conta e código não vão para a IA, mesmo que a tela tenha deixado passar.
  if (tela === "recebimentos" && temDadoDeConta(frase)) return resposta({ fora: true, nao_da: "" });
  let montagem = null;
  const montavel = telaPorId(tela);
  if (montavel) {
    const { data: eventos } = await a.ticketeria.from("ticketeria_eventos").select("id").eq("loja_id", a.loja.id).limit(500);
    montagem = lerMontagem(montavel, corpo.montagem, (eventos ?? []).map(e => e.id));
  }
  const r = await entenderTelaComClaude(a.loja.organization_id, { tela, frase, hoje: hojeEmBrasilia(), nomes: lerNomes(corpo.nomes), montagem });
  if (r.tipo === "comando") return resposta({ comando: r.comando, nao_da: r.nao_da });
  if (r.tipo === "montar") return resposta({ montar: { ordem: r.ordem, trazer: r.trazer, nao_da: r.nao_da } });
  if (r.tipo === "fora") return resposta({ fora: true, nao_da: r.nao_da });
  if (r.motivo === "teto") return resposta({ teto: true });
  return resposta(r.motivo === "desligada" ? { desligada: true } : { aviso: "Não deu agora. Tente de novo." });
}
