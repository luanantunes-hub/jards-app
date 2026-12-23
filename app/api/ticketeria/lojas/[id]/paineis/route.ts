// /api/ticketeria/lojas/{id}/paineis: os painéis do Início da Ticketeria.
// GET: o catálogo (cada painel pronto com o seu número de destaque), os eventos, a situação da conta de recebimento
//   a capa do próximo evento publicado com sessão por vir (o fundo do alto do Início; sem capa, a tela usa a foto padrão),
//   e o primeiro nome de quem vê ("Boa noite, Luan").
// POST: um painel calculado, a partir de um painel pronto (id), de uma receita (um painel salvo) ou de uma pergunta.
//   A pergunta tenta primeiro o atalho local (sem custo); sem atalho, vai ao Claude, que só devolve a receita.
//   Quando o pedido precisa de um dado que os painéis não têm, a resposta é o acompanhamento (`falta`): conectar o Meta ou
//   o Google Ads, se o dado vem de anúncio e a conexão não existe; pedir à equipe, se o Jards não tem o dado; e perguntas que já dá para fazer.
//   Estimativa, plano ou opinião (“quantas pessoas viriam num show de jazz?”) volta como `conversa`: a tela passa a pergunta para a conversa em texto.
// Quem pede precisa EDITAR a Ticketeria da organização (as listas de compras têm nome de comprador). Só leitura.

import { type NextRequest } from "next/server";
import { autorizarLoja, resposta } from "@/lib/ticketeria/pagamento/autorizar-loja";
import { createAdminClient } from "@/lib/supabase/admin";
import type { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { isRateLimited } from "@/lib/mcp/rateLimit";
import { CATALOGO, PERIODOS, acharLocal, faltaLocal, painelPronto, validarReceita, type FonteQueFalta, type Periodo, type Receita } from "@/lib/ticketeria/paineis";
import { calcularPainel, destaqueDoPainel } from "@/lib/ticketeria/paineis-calculo";
import { conexoesDeMidia, dadosDosPaineis } from "@/lib/ticketeria/paineis-servidor";
import { perguntarAoClaude } from "@/lib/ticketeria/paineis-ia";

export const dynamic = "force-dynamic";
const MAX_PERGUNTA = 300;
/** Quantos painéis o Início calcula de uma vez (todas as visualizações da lista, numa leitura só do banco). */
const MAX_LISTA = 80;

export async function GET(_req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const a = await autorizarLoja(rota, { chave: "paineis", max: 60 });
  if (a.erro) return a.erro;
  try {
    const admin = createAdminClient();
    const [dados, { data: conta }, capa] = await Promise.all([
      dadosDosPaineis(admin, a.loja.id),
      a.admin.from("ticketeria_contas_asaas").select("situacao").eq("loja_id", a.loja.id).maybeSingle(),
      capaDoProximoEvento(a.admin, a.loja.id).catch(() => null),
    ]);
    const { data: perfil } = await admin.from("profiles").select("full_name").eq("id", a.user.id).maybeSingle();
    const nomeCompleto = String(perfil?.full_name ?? a.user.user_metadata?.full_name ?? a.user.user_metadata?.name ?? "").trim();
    const nome = nomeCompleto.split(/\s+/)[0] || null;
    const catalogo = CATALOGO.filter(p => !p.precisaEvento).map(p => ({ id: p.id, titulo: p.receita.titulo, destaque: destaqueDoPainel(dados, p.receita) }));
    const situacao = conta?.situacao === "aprovada" || conta?.situacao === "pendente" || conta?.situacao === "bloqueada" ? conta.situacao : "sem_conta";
    const pagasHoje = calcularPainel(dados, { titulo: "", periodo: "hoje", evento: null, blocos: [{ tipo: "numero", medida: "pedidos", comparar: false }] }).blocos[0];
    return resposta({
      catalogo, eventos: dados.eventos, conta_situacao: situacao,
      tem_vendas: dados.pedidos.length > 0, pagas_hoje: pagasHoje.tipo === "numero" ? pagasHoje.valor : 0, capa, nome,
    });
  } catch (erro) {
    console.error("[ticketeria] painéis:", erro instanceof Error ? erro.message : erro);
    return resposta({ error: "falha_ao_ler" }, 500);
  }
}

/** Só endereço https entra no fundo (vai para dentro de um url() de CSS). */
function enderecoSeguro(valor: string | null): string | null {
  if (!valor) return null;
  try {
    const u = new URL(valor);
    return u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** A capa do próximo evento publicado (sessão por vir, não cancelada) que tenha imagem. */
async function capaDoProximoEvento(t: ReturnType<typeof clienteDaTicketeria>, lojaId: string): Promise<{ imagem: string; titulo: string } | null> {
  const { data: eventos } = await t.from("ticketeria_eventos").select("id, titulo, imagem_url").eq("loja_id", lojaId).eq("situacao", "publicado").not("imagem_url", "is", null);
  const comCapa = (eventos ?? []).map(e => ({ ...e, imagem: enderecoSeguro(e.imagem_url) })).filter(e => e.imagem);
  if (!comCapa.length) return null;
  const { data: sessao } = await t.from("ticketeria_sessoes").select("evento_id").in("evento_id", comCapa.map(e => e.id)).is("cancelada_em", null)
    .gte("inicio", new Date().toISOString()).order("inicio").limit(1).maybeSingle();
  const evento = comCapa.find(e => e.id === sessao?.evento_id);
  return evento?.imagem ? { imagem: evento.imagem, titulo: evento.titulo } : null;
}

type Corpo = { lista?: unknown; id?: unknown; receita?: unknown; pergunta?: unknown; aberto?: unknown; periodo?: unknown; evento?: unknown };

export async function POST(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const a = await autorizarLoja(rota, { chave: "paineis", max: 60 });
  if (a.erro) return a.erro;
  let corpo: Corpo;
  try { corpo = (await req.json()) as Corpo; } catch { return resposta({ error: "corpo_invalido" }, 400); }
  try {
    const dados = await dadosDosPaineis(createAdminClient(), a.loja.id);
    const ids = dados.eventos.map(e => e.id);
    const periodo = typeof corpo.periodo === "string" && corpo.periodo in PERIODOS ? (corpo.periodo as Periodo) : undefined;
    const evento = corpo.evento === null ? null : typeof corpo.evento === "string" && ids.includes(corpo.evento) ? corpo.evento : undefined;
    const devolver = (receita: Receita, origem: { id?: string; novo?: boolean; ajuste?: boolean }, escolha: { periodo?: Periodo; evento?: string | null } = { periodo, evento }) =>
      resposta({ receita, ...origem, painel: calcularPainel(dados, receita, escolha) });

    // O Início inteiro: cada visualização da lista (pronta pelo id, criada pela receita) calculada sobre a mesma leitura dos dados.
    // A que não vale mais (receita com evento apagado, pronta que saiu do catálogo) volta null, e a tela diz que não carregou.
    if (Array.isArray(corpo.lista)) {
      const paineis = corpo.lista.slice(0, MAX_LISTA).map(item => {
        const o = (item ?? {}) as { id?: unknown; receita?: unknown };
        const pronto = typeof o.id === "string" ? painelPronto(o.id) : null;
        const receita = pronto ? pronto.receita : o.receita !== undefined ? validarReceita(o.receita, ids) : null;
        return receita ? { receita, ...(pronto ? { id: pronto.id } : {}), painel: calcularPainel(dados, receita) } : null;
      });
      return resposta({ paineis });
    }
    if (typeof corpo.id === "string") {
      const pronto = painelPronto(corpo.id);
      return pronto ? devolver(pronto.receita, { id: pronto.id }) : resposta({ error: "painel_nao_encontrado" }, 404);
    }
    if (corpo.receita !== undefined) {
      const receita = validarReceita(corpo.receita, ids);
      return receita ? devolver(receita, { novo: true }) : resposta({ error: "receita_invalida" }, 400);
    }
    const pergunta = typeof corpo.pergunta === "string" ? corpo.pergunta.trim().slice(0, MAX_PERGUNTA) : "";
    if (!pergunta) return resposta({ error: "sem_pergunta" }, 400);

    const admin = createAdminClient();
    // Pergunta de anúncio sem a conexão daquela rede: o acompanhamento vem direto, sem gastar a IA. Com a conexão, a IA monta o painel.
    const anuncio = faltaLocal(pergunta);
    if (anuncio) {
      const falta = await acompanhar(admin, a.loja.id, anuncio.fonte, anuncio.oQue, []);
      if (falta.conectar.length) return resposta({ falta });
    }
    const local = acharLocal(pergunta, dados.eventos);
    if (local) {
      const pronto = painelPronto(local.id)!;
      return devolver(pronto.receita, { id: pronto.id }, { periodo: local.periodo, evento: local.evento ?? null });
    }
    if (isRateLimited(`paineis-ia:${a.user.id}`, 15)) return resposta({ erro: "ocupada" });
    const aberto = corpo.aberto !== undefined ? validarReceita(corpo.aberto, ids) : null;
    const r = await perguntarAoClaude(a.loja.organization_id, pergunta, dados.eventos, aberto);
    if (r.tipo === "erro") return resposta({ erro: r.motivo });
    if (r.tipo === "fora") return resposta({ fora: true });
    if (r.tipo === "conversa") return resposta({ conversa: true });
    if (r.tipo === "falta") return resposta({ falta: await acompanhar(admin, a.loja.id, r.fonte, r.oQue, r.alternativas) });
    if (r.tipo === "usar") {
      const pronto = painelPronto(r.id)!;
      return devolver(pronto.receita, { id: pronto.id }, { periodo: r.periodo, evento: r.evento ?? null });
    }
    return devolver(r.receita, { novo: true, ajuste: r.ajuste && aberto !== null }, {});
  } catch (erro) {
    console.error("[ticketeria] painel:", erro instanceof Error ? erro.message : erro);
    return resposta({ error: "falha_ao_ler" }, 500);
  }
}

/** O acompanhamento de um pedido que os painéis não atendem: o porquê, o que conectar, se cabe pedir à equipe e o que já dá para ver. */
export type Acompanhamento = { motivo: string; oQue: string; conectar: ("meta" | "google_ads" | "ga4")[]; pedir: boolean; alternativas: string[] };
const NOME_DA_REDE = { meta: "o Meta", google_ads: "o Google Ads" } as const;
const PERTO_DE_ANUNCIO = ["Vendas por canal no mês", "De onde vieram as compras de cada evento", "Cupons mais usados"];
const PERTO_DO_PUBLICO = ["Compradores novos e os que voltaram", "Quem mais compra", "Vendas por canal no mês"];

async function acompanhar(admin: ReturnType<typeof createAdminClient>, lojaId: string, fonte: FonteQueFalta, oQue: string, sugeridas: string[]): Promise<Acompanhamento> {
  const alternativas = (lista: string[]) => [...new Set([...sugeridas, ...lista])].slice(0, 5);
  if (fonte === "nenhuma") return { motivo: `O Jards ainda não tem ${oQue}.`, oQue, conectar: [], pedir: true, alternativas: alternativas(PERTO_DO_PUBLICO) };
  const ligadas = await conexoesDeMidia(admin, lojaId).catch(() => ({ meta: false, google_ads: false, ga4: false }));
  const redes = fonte === "anuncios" ? (["meta", "google_ads"] as const) : ([fonte] as const);
  // "Anúncios" sem rede dita: basta uma das duas ligada.
  const faltam = fonte === "anuncios" && redes.some(r => ligadas[r]) ? [] : redes.filter(r => !ligadas[r]);
  if (faltam.length === 0) return { motivo: `Os painéis ainda não mostram ${oQue}.`, oQue, conectar: [], pedir: true, alternativas: alternativas(PERTO_DE_ANUNCIO) };
  const nomes = faltam.map(r => NOME_DA_REDE[r]).join(" e ");
  const motivo = faltam.length > 1 ? `Os números dos anúncios vêm do Meta e do Google Ads, que ainda não estão conectados.` : `Os números dos anúncios vêm de ${nomes}, que ainda não está conectado.`;
  return { motivo: motivo.replace("vêm de o ", "vêm do "), oQue, conectar: [...faltam], pedir: false, alternativas: alternativas(PERTO_DE_ANUNCIO) };
}
