// "Decidir" (Luan, 24/12/2026): o Jards deixa o trabalho pronto e a pessoa só responde. Cada decisão é uma pergunta com o motivo em números da própria casa, o que acontece se
// disser sim e o botão que faz. Regras: só vira decisão o que tem conta feita (nunca palpite); o que alguém já decidiu há menos de uma semana não volta; o que custa mais se
// demorar vem primeiro. Aqui, só lógica: quem lê o banco é decisoes-servidor.ts e quem grava é components/ticketeria/acoes-da-decisao.ts. Testes: tests/ticketeria-decisoes.test.ts.

import { precoParaMostrar, situacaoDoLote } from "@/lib/ticketeria/catalogo";
import { partesNoFuso } from "@/lib/ticketeria/eventos";
import { quantasAvisarPorPadrao, type EsperaDaLoja } from "@/lib/ticketeria/espera";
import type { LinhaDoQuadro, NoiteDaCasa, QuadroDoEvento } from "@/lib/ticketeria/precificacao";
import type { EstimativaDaSessao, ProcuraSobrando } from "@/lib/ticketeria/previsao-sessao";
import { alvoDaRegua, lerRegua, quandoCompensa } from "@/lib/ticketeria/regua-de-preco";
import {
  PASSO_DO_PRECO, lotesDaSessao, mudancasDePreco, precoComPasso, quandoCurto, sessaoAMais,
  type CatalogoDoToque, type MudancaDePreco, type SessaoNova, type SessaoTocavel,
} from "@/lib/ticketeria/toque-nas-sessoes";

const DIA = 86_400_000;
/** Depois de um sim ou de um "agora não", o assunto só volta passado este tempo. */
export const DIAS_DE_SOSSEGO = 7;
/** Evento em rascunho só vira pergunta a esta distância da estreia: antes disso ele pode estar esperando de propósito. */
export const DIAS_PARA_ABRIR = 60;
export const MAX_DECISOES = 6;

export type SessaoDaDecisao = { quando: string; venda: { vendidos: number; lugares: number } | null };
type Comum = { /** O mesmo assunto tem sempre o mesmo id: é por ele que o "agora não" lembra. */ id: string; evento: { id: string; titulo: string }; pergunta: string; porque: string; /** O que a conta diz, e o que ela não sabe. */ conta: string | null; /** As sessões de que se fala, com a venda quando ela é o assunto. */ sessoes: SessaoDaDecisao[]; /** O que acontece ao dizer sim. */ aviso: string | null; sim: string };
export type DecisaoDePreco = Comum & { tipo: "preco"; direcao: "subir" | "baixar"; tocadas: SessaoTocavel[]; catalogo: CatalogoDoToque; linhas: LinhaDoQuadro[]; noites: NoiteDaCasa[]; mudancas: MudancaDePreco[]; /** O preço de hoje e o sugerido; com vários preços, o menor deles. */ de: number; para: number; precos: number[]; proximos: number[] };
export type OpcaoDeSessao = { rotulo: string; previsao: string; nova: SessaoNova };
export type Decisao = DecisaoDePreco
  | (Comum & { tipo: "sessao"; opcoes: OpcaoDeSessao[] })
  | (Comum & { tipo: "espera"; sessao: string; ingresso: string; nomeDoIngresso: string; quantas: number; /** Quem recebe, na ordem. */ quem: string[] })
  | (Comum & { tipo: "abrir" });

export type EventoParaDecidir = {
  id: string; titulo: string; situacao: "rascunho" | "publicado"; criadoEm: string; sessoes: SessaoTocavel[]; catalogo: CatalogoDoToque;
  /** Sessões com o preço próprio mexido há menos de uma semana. */ precoRecente: ReadonlySet<string>; /** A última sessão marcada no evento. */ ultimaSessaoCriadaEm: string | null;
  /** Null quando não há leitura ou quando o preço anda sozinho (preço dinâmico). */ quadro: QuadroDoEvento | null;
  procura: { procura: ProcuraSobrando; opcoes: EstimativaDaSessao[] } | null;
};
export type CasaParaDecidir = { eventos: EventoParaDecidir[]; espera: EsperaDaLoja; /** O início de cada sessão por vir que tem gente na espera. */ inicioDaSessao: ReadonlyMap<string, string>; /** Já avisou alguém hoje: espera a pessoa responder. */ avisouHoje: ReadonlySet<string>; contaAprovada: boolean };

const quantos = (n: number, um: string, varios: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;
const faltam = (dias: number) => (dias <= 0 ? "é hoje" : dias === 1 ? "falta 1 dia" : `faltam ${dias} dias`);
/** Dias de calendário no fuso do lugar: às 23h, a sessão das 20h do dia seguinte é amanhã, não hoje. */
const diasAte = (s: Pick<SessaoTocavel, "inicio" | "fuso">, agora: number) => Math.max(0, Math.round((Date.parse(partesNoFuso(s.inicio, s.fuso).dia) - Date.parse(partesNoFuso(new Date(agora).toISOString(), s.fuso).dia)) / DIA));
const recente = (iso: string | null, agora: number) => iso !== null && agora - Date.parse(iso) < DIAS_DE_SOSSEGO * DIA;
const chavear = (sessao: string, ingresso: string) => `${sessao}|${ingresso}`;

function decisaoDePreco(e: EventoParaDecidir, direcao: "subir" | "baixar", agora: number): { d: DecisaoDePreco; urgencia: number } | null {
  if (!e.quadro) return null;
  // Todos os setores da sessão precisam pedir a mesma coisa: num setor sem comparação, o Jards não sugere preço.
  const todosPedem = (id: string) => { const l = e.quadro!.linhas.filter(x => x.sessaoId === id); return l.length > 0 && l.every(x => x.sugestao.direcao === direcao); };
  const tocadas = e.sessoes.filter(s => s.situacao === "agendada" && !s.esgotou && diasAte(s, agora) >= 1 && !e.precoRecente.has(s.id) && todosPedem(s.id));
  const alvo = tocadas.length ? alvoDaRegua(tocadas, e.catalogo, null, agora) : null;
  if (!alvo) return null;
  const pct = direcao === "subir" ? PASSO_DO_PRECO : -PASSO_DO_PRECO, mudancas = mudancasDePreco(tocadas, e.catalogo, pct, agora);
  const ids = new Set(tocadas.map(s => s.id)), linhas = e.quadro.linhas.filter(l => ids.has(l.sessaoId)), para = precoComPasso(alvo.de, pct), leitura = lerRegua(linhas, alvo.de, para);
  // Baixar e, mesmo com a casa cheia, render menos; subir quando já não se espera venda: não são sugestões que se façam.
  if (!mudancas.length || !leitura || (direcao === "baixar" ? leitura.naoCabe : leitura.previsto <= leitura.vendidos)) return null;
  const um = alvo.precos.length === 1, verbo = direcao === "subir" ? "Subir" : "Baixar", n = tocadas.length, dias = diasAte(tocadas[0], agora);
  const parte = Math.round(((direcao === "subir" ? leitura.baixo : leitura.alto) / Math.max(1, leitura.lugares)) * 100);
  const cenario = `${direcao === "subir" ? "No cenário mais fraco" : "No cenário mais forte"}, ${n === 1 ? "chega" : "chegam"} a ${Math.min(100, parte)}% da casa`;
  const compensa = quandoCompensa(leitura, alvo.de, para);
  const setores = new Set(linhas.map(l => l.setorId));
  return {
    urgencia: dias,
    d: {
      id: `preco|${e.id}|${direcao}`, tipo: "preco", direcao, evento: { id: e.id, titulo: e.titulo },
      pergunta: `${verbo} ${um ? `o ingresso de ${e.titulo} para ${precoParaMostrar(para)}` : `${PASSO_DO_PRECO}% nos ingressos de ${e.titulo}`}${n > 1 ? ` em ${n} sessões` : ""}?`,
      porque: `${n === 1 ? "Vendeu" : "Venderam"} ${leitura.vendidos.toLocaleString("pt-BR")} de ${quantos(leitura.lugares, "lugar", "lugares")} e ${n === 1 ? faltam(dias) : `${faltam(dias)} para a primeira`}. ${cenario}, pelo que sessões parecidas suas venderam.`,
      conta: !compensa ? "Pela previsão, quase nada mais vende neste preço." : `${compensa}. ${direcao === "subir" ? "O Jards não sabe quantas vendas o preço maior afasta." : "O Jards não sabe quantas vendas o preço menor traz."}`,
      sessoes: tocadas.map(s => ({ quando: quandoCurto(s.inicio, s.fuso), venda: s.vendidos !== null && s.lugares ? { vendidos: s.vendidos, lugares: s.lugares } : null })),
      aviso: "Vale para as próximas compras. Quem já comprou não muda.", sim: um ? `${verbo} para ${precoParaMostrar(para)}` : `${verbo} ${PASSO_DO_PRECO}%`,
      tocadas, catalogo: e.catalogo, linhas, noites: setores.size === 1 ? e.quadro.noites.filter(x => setores.has(x.setorId)) : [], mudancas, de: alvo.de, para, precos: alvo.precos, proximos: alvo.proximos,
    },
  };
}

function decisaoDeSessao(e: EventoParaDecidir, agora: number): { d: Decisao; urgencia: number } | null {
  if (!e.procura || recente(e.ultimaSessaoCriadaEm, agora)) return null;
  const { procura } = e.procura;
  const opcoes = [...e.procura.opcoes].sort((a, b) => b.baixo + b.alto - (a.baixo + a.alto)).flatMap(o => {
    const s = sessaoAMais([o], e.sessoes, agora);
    if (!s) return [];
    const { fuso, previsao, ...nova } = s;
    return [{ rotulo: quandoCurto(nova.inicio, fuso), previsao, nova }];
  });
  if (!opcoes.length) return null;
  return {
    urgencia: 5,
    d: {
      id: `sessao|${e.id}`, tipo: "sessao", evento: { id: e.id, titulo: e.titulo }, pergunta: `Abrir mais uma sessão de ${e.titulo}?`,
      porque: `${procura.esgotadas === 1 ? "1 sessão esgotou" : `${procura.esgotadas} sessões esgotaram`}${procura.naEspera > 0 ? ` e ${quantos(procura.naEspera, "pessoa está", "pessoas estão")} na lista de espera` : ` de ${procura.sessoes}`}.`,
      conta: "A previsão vem de como esse dia e horário vende na sua casa. Parte desse público compraria outra sessão.",
      sessoes: [], aviso: "Entra à venda na hora, com os mesmos ingressos. Confira antes se a casa e a equipe estão livres nesse dia.", sim: "Abrir a sessão", opcoes,
    },
  };
}

function decisaoDeAbrir(e: EventoParaDecidir, contaAprovada: boolean, agora: number): { d: Decisao; urgencia: number } | null {
  const porVir = e.sessoes.filter(s => s.situacao === "agendada");
  // Quem criou hoje ainda está montando.
  if (!porVir.length || agora - Date.parse(e.criadoEm) < DIA) return null;
  const dias = diasAte(porVir[0], agora);
  if (dias > DIAS_PARA_ABRIR) return null;
  const c = e.catalogo, daSala = (s: SessaoTocavel) => new Set(c.setores.filter(x => x.local_id === s.local_id && (!s.sala_id || x.sala_id === s.sala_id)).map(x => x.id));
  const aVenda = (s: SessaoTocavel) => { const setores = daSala(s); return c.ingressos.some(i => !i.arquivado && setores.has(i.setor_id) && c.lotes.some(l => l.ingresso_id === i.id && situacaoDoLote(l, agora) !== "encerrado")); };
  if (!porVir.every(aVenda)) return null;
  // Sem a conta de recebimento aprovada, a venda paga não acontece: abrir não adianta.
  if (!contaAprovada && porVir.some(s => lotesDaSessao(s, c, agora).length > 0)) return null;
  return {
    urgencia: dias,
    d: {
      id: `abrir|${e.id}`, tipo: "abrir", evento: { id: e.id, titulo: e.titulo }, pergunta: `Abrir as vendas de ${e.titulo}?`,
      porque: `${porVir.length === 1 ? "A sessão" : `As ${porVir.length} sessões`} e os ingressos estão prontos, e ${faltam(dias)}${porVir.length > 1 ? " para a primeira" : ""}. O evento segue em rascunho: ninguém consegue comprar.`,
      conta: null, sessoes: porVir.map(s => ({ quando: quandoCurto(s.inicio, s.fuso), venda: null })), aviso: "A página de compra entra no ar na hora.", sim: "Abrir as vendas",
    },
  };
}

function decisoesDaEspera(casa: CasaParaDecidir, agora: number): { d: Decisao; urgencia: number }[] {
  const publicados = new Map(casa.eventos.filter(e => e.situacao === "publicado").flatMap(e => e.sessoes.map(s => [s.id, e] as const)));
  return casa.espera.sessoes.flatMap(s => {
    const inicio = casa.inicioDaSessao.get(s.id), evento = publicados.get(s.id);
    if (!inicio || !evento || Date.parse(inicio) <= agora) return [];
    return s.ingressos.flatMap(i => {
      const esperando = i.pessoas.filter(p => !p.avisado_em);
      if (i.livres <= 0 || !esperando.length || casa.avisouHoje.has(chavear(s.id, i.id))) return [];
      const quantas = quantasAvisarPorPadrao(esperando, i.livres);
      return [{ urgencia: 0, d: {
        id: `espera|${s.id}|${i.id}`, tipo: "espera" as const, evento: { id: evento.id, titulo: evento.titulo }, pergunta: `Avisar ${quantas === 1 ? "a primeira pessoa" : `as ${quantas} primeiras pessoas`} da lista de espera de ${evento.titulo}?`,
        porque: `${i.livres === 1 ? "Há 1 lugar livre" : `Há ${i.livres.toLocaleString("pt-BR")} lugares livres`} (${i.nome}) e ${quantos(esperando.length, "pessoa esperando", "pessoas esperando")}.`,
        conta: null, sessoes: [{ quando: s.quando, venda: null }], aviso: "O e-mail sai na hora, na ordem de chegada, e não dá para voltar atrás. O lugar não fica reservado.", sim: quantas === 1 ? "Enviar o e-mail" : `Enviar para ${quantas} pessoas`, sessao: s.id, ingresso: i.id, nomeDoIngresso: i.nome, quantas, quem: esperando.slice(0, quantas).map(p => p.nome),
      } }];
    });
  });
}

/** As decisões da casa, a que mais perde com a demora primeiro. */
export function montarDecisoes(casa: CasaParaDecidir, agora: number): Decisao[] {
  const todas = [
    ...decisoesDaEspera(casa, agora),
    ...casa.eventos.flatMap(e => (e.situacao === "rascunho" ? [decisaoDeAbrir(e, casa.contaAprovada, agora)] : [decisaoDeSessao(e, agora), decisaoDePreco(e, "baixar", agora), decisaoDePreco(e, "subir", agora)])),
  ].filter(x => x !== null);
  return todas.sort((a, b) => a.urgencia - b.urgencia || a.d.id.localeCompare(b.d.id)).slice(0, MAX_DECISOES).map(x => x.d);
}
/** O par que diz de quem é um aviso já mandado. */
export const parDaEspera = chavear;

/** Alguém mexeu no preço enquanto a pessoa pensava? Confere com o banco, antes de gravar, o preço próprio da sessão e o do lote que ela seguia. */
export const precoMudou = (mudancas: readonly MudancaDePreco[], precos: CatalogoDoToque["precos"], lotes: readonly { id: string; preco_centavos: number }[]) => mudancas.some(m =>
  (precos.find(p => p.sessao_id === m.sessao && p.lote_id === m.lote)?.preco_centavos ?? null) !== m.antes || (m.antes === null && lotes.find(l => l.id === m.lote)?.preco_centavos !== m.de));

// ─── "Agora não" ────────────────────────────────────────────────────────────

/** O que foi deixado para depois neste navegador: id da decisão → até quando ela fica quieta (ms). O que venceu sai. */
export function lerDepois(guardado: string | null, agora: number): Record<string, number> {
  try {
    const j: unknown = JSON.parse(guardado ?? "{}");
    return j && typeof j === "object" && !Array.isArray(j) ? Object.fromEntries(Object.entries(j).filter((x): x is [string, number] => typeof x[1] === "number" && x[1] > agora)) : {};
  } catch { return {}; }
}
export const sossegarAte = (agora: number) => agora + DIAS_DE_SOSSEGO * DIA;

/** "o que eu tenho para decidir?", "tem alguma decisão pendente?", "me mostra as decisões": o chat leva às decisões. */
export function pedeDecisoes(frase: string): boolean {
  const f = frase.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ").trim();
  return /^(?:(?:me )?(?:mostr\w+|ver|abr\w+|traz\w*|quais(?: sao)?|tem|ha) )?(?:(?:as|alguma|minhas|as minhas) )?decis(?:ao|oes)(?: (?:pendentes?|de hoje|para hoje|em aberto|que faltam|da semana))?$/.test(f)
    || /^(?:o )?(?:que|q) (?:eu )?(?:tenho|falta|preciso|tem|devo|posso)(?: (?:que|para|pra|de|a))? (?:decidir|resolver)(?: (?:hoje|agora|essa semana|esta semana))?$/.test(f);
}
