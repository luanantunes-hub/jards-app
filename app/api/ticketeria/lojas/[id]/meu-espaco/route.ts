// /api/ticketeria/lojas/{id}/meu-espaco: o menu que a pessoa arrumou, as telas que ela criou e o que pediu para a IA lembrar (lib/ticketeria/meu-espaco.ts). Mora em
// ticketeria_montagens, cada parte numa linha. GET: tudo, e os ids das telas que ela arrumou. PUT { qual, valor }: troca uma parte inteira; vazia, apaga a linha.
// Quem pede precisa EDITAR a Ticketeria e só vê e grava o que é dela.

import { type NextRequest } from "next/server";
import { CABE, LINHAS, VAZIO, lerMemoria, lerMenu, lerTelas, linhaDasVersoes, tamanho, type MeuEspaco, type ParteDoEspaco } from "@/lib/ticketeria/meu-espaco";
import { eventosDaLoja, gravarLinha, linhasDe, semTabela } from "@/lib/ticketeria/meu-espaco-servidor";
import { TELAS } from "@/lib/ticketeria/montagem";
import { autorizarLoja, resposta } from "@/lib/ticketeria/pagamento/autorizar-loja";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const a = await autorizarLoja(rota, { chave: "meu-espaco", max: 60 });
  if (a.erro) return a.erro;
  const [{ data, error }, eventos] = await Promise.all([linhasDe(a), eventosDaLoja(a)]);
  if (error && semTabela(error)) return resposta({ ...VAZIO, arrumadas: [], indisponivel: true });
  if (error) { console.error("[ticketeria] meu espaço:", error.message); return resposta({ error: "falha_ao_ler" }, 500); }
  const linha = (nome: string) => data?.find(l => l.tela === nome)?.montagem;
  const telas = lerTelas(linha(LINHAS.telas), eventos);
  return resposta({ menu: lerMenu(linha(LINHAS.menu), telas), telas, memoria: lerMemoria(linha(LINHAS.memoria)), arrumadas: (data ?? []).map(l => l.tela).filter(t => Object.hasOwn(TELAS, t)) });
}

export async function PUT(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const a = await autorizarLoja(rota, { chave: "meu-espaco", max: 60 });
  if (a.erro) return a.erro;
  let corpo: { qual?: unknown; valor?: unknown };
  try { corpo = (await req.json()) as typeof corpo; } catch { return resposta({ error: "corpo_invalido" }, 400); }
  if (typeof corpo.qual !== "string" || !Object.hasOwn(LINHAS, corpo.qual) || !Array.isArray(corpo.valor)) return resposta({ error: "parte_invalida" }, 400);
  const qual = corpo.qual as ParteDoEspaco;
  const [{ data: antes, error: aoLer }, eventos] = await Promise.all([linhasDe(a).in("tela", [LINHAS.telas]), eventosDaLoja(a)]);
  if (aoLer) return semTabela(aoLer) ? resposta({ indisponivel: true }) : resposta({ error: "falha_ao_ler" }, 500);
  const tinha = lerTelas(antes?.[0]?.montagem, eventos);
  const valor: MeuEspaco[ParteDoEspaco] = qual === "telas" ? lerTelas(corpo.valor, eventos) : qual === "menu" ? lerMenu(corpo.valor, tinha) : lerMemoria(corpo.valor);
  if (tamanho(valor) > CABE) return resposta({ error: "grande_demais" }, 413);
  const { error } = await gravarLinha(a, LINHAS[qual], valor);
  if (error) { console.error("[ticketeria] meu espaço:", error.message); return resposta({ error: "falha_ao_gravar" }, 500); }
  if (qual === "telas") {
    // A arrumação da tela que acabou de sair fica até a próxima mudança, para o “Desfazer” trazê-la inteira. A das que saíram antes vai embora.
    const vivas = new Set([...tinha, ...(valor as MeuEspaco["telas"])].map(t => t.id));
    const { data: soltas } = await linhasDe(a);
    const lixo = (soltas ?? []).map(l => l.tela).filter(t => { const id = t.replace(linhaDasVersoes(""), ""); return id.startsWith("minha-") && !vivas.has(id); });
    if (lixo.length) await a.admin.from("ticketeria_montagens").delete().eq("loja_id", a.loja.id).eq("user_id", a.user.id).in("tela", lixo);
  }
  return resposta({ valor });
}
