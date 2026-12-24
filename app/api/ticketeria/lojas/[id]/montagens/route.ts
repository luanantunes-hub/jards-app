// /api/ticketeria/lojas/{id}/montagens: como cada pessoa montou cada tela da Ticketeria (tabela `ticketeria_montagens`; as regras são de lib/ticketeria/montagem.ts).
// GET ?tela=pedidos: { montagem } (a de sempre, se a pessoa nunca mexeu); com &versoes=1, também { versoes, desde }: como a tela já esteve. PUT { tela, montagem }:
// guarda, e a que valia antes vira uma versão; a de sempre apaga a linha.
// Quem pede precisa EDITAR a Ticketeria e só vê e grava a própria montagem. Enquanto a tabela não existe no banco, responde { indisponivel: true } e a tela
// guarda neste navegador.

import { type NextRequest } from "next/server";
import { guardarVersao, lerVersoes, linhaDasVersoes } from "@/lib/ticketeria/meu-espaco";
import { acharTela, eventosDaLoja, gravarLinha, linhasDe, semTabela } from "@/lib/ticketeria/meu-espaco-servidor";
import { ehPadrao, lerMontagem } from "@/lib/ticketeria/montagem";
import { autorizarLoja, resposta } from "@/lib/ticketeria/pagamento/autorizar-loja";

export const dynamic = "force-dynamic";
const COMECO = new Date(0).toISOString();

export async function GET(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const a = await autorizarLoja(rota, { chave: "montagens", max: 120 });
  if (a.erro) return a.erro;
  const eventos = await eventosDaLoja(a), tela = await acharTela(a, req.nextUrl.searchParams.get("tela"), eventos);
  if (!tela) return resposta({ error: "tela_invalida" }, 400);
  const comVersoes = req.nextUrl.searchParams.get("versoes") === "1";
  const { data, error } = await linhasDe(a).in("tela", comVersoes ? [tela.id, linhaDasVersoes(tela.id)] : [tela.id]);
  if (error && semTabela(error)) return resposta({ indisponivel: true });
  if (error) { console.error("[ticketeria] montagem:", error.message); return resposta({ error: "falha_ao_ler" }, 500); }
  const atual = data?.find(l => l.tela === tela.id), montagem = lerMontagem(tela, atual?.montagem, eventos);
  if (!comVersoes) return resposta({ montagem });
  const versoes = lerVersoes(tela.id, data?.find(l => l.tela === linhaDasVersoes(tela.id))?.montagem, eventos);
  return resposta({ montagem, versoes, desde: atual?.updated_at ?? versoes[0]?.ate ?? null });
}

export async function PUT(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const a = await autorizarLoja(rota, { chave: "montagens", max: 120 });
  if (a.erro) return a.erro;
  let corpo: { tela?: unknown; montagem?: unknown };
  try { corpo = (await req.json()) as typeof corpo; } catch { return resposta({ error: "corpo_invalido" }, 400); }
  const eventos = await eventosDaLoja(a), tela = await acharTela(a, corpo.tela, eventos);
  if (!tela || !Array.isArray(corpo.montagem)) return resposta({ error: "montagem_invalida" }, 400);
  const montagem = lerMontagem(tela, corpo.montagem, eventos), agora = new Date();
  const { data, error: aoLer } = await linhasDe(a).in("tela", [tela.id, linhaDasVersoes(tela.id)]);
  if (aoLer && semTabela(aoLer)) return resposta({ indisponivel: true });
  if (aoLer) { console.error("[ticketeria] montagem:", aoLer.message); return resposta({ error: "falha_ao_ler" }, 500); }
  const linha = data?.find(l => l.tela === tela.id), antes = lerMontagem(tela, linha?.montagem, eventos);
  if (JSON.stringify(antes) === JSON.stringify(montagem)) return resposta({ montagem });
  const { error } = await gravarLinha(a, tela.id, ehPadrao(tela, montagem) ? [] : montagem, agora);
  if (error) { console.error("[ticketeria] montagem:", error.message); return resposta({ error: "falha_ao_gravar" }, 500); }
  const versoes = lerVersoes(tela.id, data?.find(l => l.tela === linhaDasVersoes(tela.id))?.montagem, eventos);
  const novas = guardarVersao(versoes, { montagem: antes, desde: linha?.updated_at ?? versoes[0]?.ate ?? COMECO }, agora);
  // A versão é um extra: se ela não grava, a mudança da pessoa vale do mesmo jeito.
  if (novas !== versoes) { const { error: e } = await gravarLinha(a, linhaDasVersoes(tela.id), novas, agora); if (e) console.error("[ticketeria] versões:", e.message); }
  return resposta({ montagem });
}
