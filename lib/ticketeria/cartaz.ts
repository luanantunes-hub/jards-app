// "Mostrar" (Luan, 24/12/2026): as contas entre o que a IA copiou do cartaz e o evento que vai ser criado. A IA só copia; aqui se decide o ano (pelo dia da semana escrito),
// abrem-se as temporadas, acha-se o lugar e o setor já cadastrados e se diz, com clareza, o que falta. Nada é inventado: o que não está no cartaz vira pergunta. Só lógica,
// sem banco nem tela. Testes: tests/ticketeria-cartaz.test.ts.

import type { CartazDaIA } from "@/lib/ticketeria/cartaz-formato";
import type { ClassificacaoIndicativa } from "@/lib/ticketeria/estados";
import { normalizar } from "@/lib/ticketeria/assistente";
import { UFS } from "@/lib/ticketeria/eventos";
import { salaDaSessao, type SalaDoEspaco } from "@/lib/ticketeria/salas";

export const MAX_PAGINAS = 4;
export const MAX_EVENTOS = 12;
export const MAX_SESSOES = 200;

export type SessaoLida = { dia: string; /** null: o cartaz não diz. */ hora: string | null; /** A pessoa deixou esta sessão de fora. */ fora?: true };
/** `alvo`: o setor já cadastrado, "todos" (o preço vale para a casa toda), "novo" (criar com este nome) ou null (falta dizer qual é). */
export type PrecoLido = { nome: string; centavos: number; meia: boolean; alvo: string | null; lugares: number | null };
export type EventoLido = {
  titulo: string; artista: string; descricao: string; classificacao: ClassificacaoIndicativa | null; duracao: number | null;
  /** `id`: um espaço já cadastrado; null com `nome` = um espaço novo. */
  lugar: { id: string | null; sala: string | null; nome: string; endereco: string; cidade: string; uf: string };
  sessoes: SessaoLida[]; precos: PrecoLido[]; /** Preços que o cartaz traz e não entram sozinhos (segundo lote, na hora), como estão escritos. */ outros: string; avisos: string[];
};
export type EspacoDaCasa = { id: string; nome: string; cidade: string | null; fuso: string; arquivado: boolean };
export type SetorDaCasa = { id: string; local_id: string; sala_id: string | null; nome: string; lugares: number; arquivado: boolean };
export type Casa = { espacos: readonly EspacoDaCasa[]; salas: readonly SalaDoEspaco[]; setores: readonly SetorDaCasa[] };

const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"];
const NOME_DO_DIA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const dois = (n: number) => String(n).padStart(2, "0");
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const limpo = (t: string, max: number) => t.replace(/\s+/g, " ").trim().slice(0, max).trim();
const naSemana = (dia: string) => new Date(`${dia}T12:00:00Z`).getUTCDay();
const curto = (dia: string) => `${dia.slice(8)}/${dia.slice(5, 7)}`;

type DataEscrita = { dia: number; mes: number; ano: number };
function existe(d: DataEscrita, ano: number): string | null {
  const dia = `${ano}-${dois(d.mes)}-${dois(d.dia)}`, x = new Date(`${dia}T12:00:00Z`);
  return !Number.isNaN(x.getTime()) && x.getUTCDate() === d.dia && x.getUTCMonth() + 1 === d.mes ? dia : null;
}

/**
 * O dia de verdade de uma data escrita quase sempre sem o ano. Vale a próxima vez que ela chega; o dia da semana escrito ao lado confere (e, quando só bate num ano que já
 * foi, o cartaz é antigo). `trocado`: o dia da semana escrito não é o dessa data.
 */
export function lerDataEscrita(d: DataEscrita, semana: string, hoje: string): { dia: string; passou: boolean; trocado: boolean } | null {
  const este = Number(hoje.slice(0, 4)), n = SEMANA.indexOf(semana);
  if (d.ano) { const dia = existe(d, d.ano < 100 ? 2000 + d.ano : d.ano); return dia && Math.abs(Number(dia.slice(0, 4)) - este) <= 5 ? { dia, passou: dia < hoje, trocado: n >= 0 && naSemana(dia) !== n } : null; }
  const anos = [este - 1, este, este + 1].flatMap(a => existe(d, a) ?? []), proxima = anos.find(x => x >= hoje) ?? null;
  if (n < 0 || !proxima || naSemana(proxima) === n) return proxima ? { dia: proxima, passou: false, trocado: false } : anos.length ? { dia: anos.at(-1)!, passou: true, trocado: false } : null;
  const antiga = anos.filter(x => x < hoje && naSemana(x) === n).at(-1);
  return antiga ? { dia: antiga, passou: true, trocado: false } : { dia: proxima, passou: false, trocado: true };
}

const horasDe = (horas: readonly string[]): (string | null)[] => { const boas = [...new Set(horas.map(h => (/^\d:/.test(h) ? `0${h}` : h)).filter(h => HORA.test(h)))]; return boas.length ? boas : [null]; };
export const chaveDaSessao = (s: SessaoLida) => `${s.dia} ${s.hora ?? ""}`;
/** Em ordem e sem repetir; um dia que já tem hora não fica também sem hora. */
export function arrumarSessoes(lista: readonly SessaoLida[]): SessaoLida[] {
  const vistas = new Map(lista.map(s => [chaveDaSessao(s), s]));
  return [...vistas.values()].filter(s => s.hora !== null || !lista.some(o => o.dia === s.dia && o.hora !== null)).sort((a, b) => chaveDaSessao(a).localeCompare(chaveDaSessao(b))).slice(0, MAX_SESSOES);
}

const palavras = (t: string) => normalizar(t).replace(/[^a-z0-9]+/g, " ").trim();
/** O espaço cadastrado que o cartaz cita: o mesmo nome, ou um dentro do outro ("Teatro Guaíra" e "Teatro Guaíra, Guairinha"), desde que a cidade não desminta. */
export function acharEspaco(nome: string, cidade: string, espacos: readonly EspacoDaCasa[]): string | null {
  const n = palavras(nome);
  if (n.length < 3) return null;
  const serve = espacos.filter(e => !e.arquivado && (!cidade || !e.cidade || palavras(e.cidade) === palavras(cidade)));
  const igual = serve.find(e => palavras(e.nome) === n);
  if (igual) return igual.id;
  const dentro = serve.filter(e => { const m = palavras(e.nome); return Math.min(m.length, n.length) >= 6 && (` ${n} `.includes(` ${m} `) || ` ${m} `.includes(` ${n} `)); });
  return dentro.length === 1 ? dentro[0].id : null;
}

/** Os setores à venda na sala do evento. */
export function setoresDoEvento(e: EventoLido, casa: Casa): SetorDaCasa[] {
  if (!e.lugar.id) return [];
  const sala = salaDaSessao(casa.salas, e.lugar.id, e.lugar.sala);
  return casa.setores.filter(s => s.local_id === e.lugar.id && !s.arquivado && (!sala || !s.sala_id || s.sala_id === sala));
}

/** Depois de trocar o lugar ou a sala, cada preço procura de novo o setor dele. */
export function casarSetores(e: EventoLido, casa: Casa): EventoLido {
  const setores = setoresDoEvento(e, casa);
  return { ...e, precos: e.precos.map(p => {
    if (!setores.length) return { ...p, alvo: "novo", nome: p.nome || "Geral" };
    const n = palavras(p.nome), igual = n ? setores.find(s => palavras(s.nome) === n) : undefined;
    const unico = e.precos.length === 1 && (setores.length === 1 || !n || n === "geral");
    return { ...p, alvo: igual?.id ?? (unico ? (setores.length === 1 ? setores[0].id : "todos") : null) };
  }) };
}

/** O que a IA copiou vira um ou mais eventos para conferir. */
export function conferirCartaz(lido: CartazDaIA, casa: Casa, hoje: string): EventoLido[] {
  return lido.eventos.filter(e => e.titulo.trim()).slice(0, MAX_EVENTOS).map(e => {
    const passadas = new Set<string>(), trocados: string[] = [], sessoes: SessaoLida[] = [];
    for (const d of e.datas) {
      const lida = lerDataEscrita(d.data, d.dia_da_semana, hoje);
      if (!lida) continue;
      if (lida.passou) { passadas.add(lida.dia); continue; }
      if (lida.trocado) trocados.push(`O cartaz diz ${NOME_DO_DIA[SEMANA.indexOf(d.dia_da_semana)]}, mas ${curto(lida.dia)} cai ${[0, 6].includes(naSemana(lida.dia)) ? "num" : "numa"} ${NOME_DO_DIA[naSemana(lida.dia)]}`);
      for (const hora of horasDe(d.horas)) sessoes.push({ dia: lida.dia, hora });
    }
    const folgas = new Set(e.dias_sem_sessao.map(x => `${x.mes}-${x.dia}`));
    let semPeriodo = false, todoDia = false;
    for (const t of e.temporadas) {
      const ate = t.ate.dia ? lerDataEscrita(t.ate, "nao_diz", hoje) : null;
      if (!ate) { semPeriodo = true; continue; }
      if (ate.passou) { passadas.add(ate.dia); continue; }
      // O começo é o que vem antes do fim: "20 de novembro a 10 de janeiro" começou neste ano, e "8 a 31" herda o mês do fim.
      const mes = t.de.mes || t.ate.mes, anoDoFim = Number(ate.dia.slice(0, 4));
      const comeco = t.de.dia ? [t.de.ano ? (t.de.ano < 100 ? 2000 + t.de.ano : t.de.ano) : anoDoFim, anoDoFim - 1].map(a => existe({ ...t.de, mes }, a)).find(x => x !== null && x <= ate.dia) ?? null : null;
      const dias = [...new Set(t.dias_da_semana.map(d => SEMANA.indexOf(d)))];
      if (!dias.length) todoDia = true;
      const x = new Date(`${comeco && comeco > hoje ? comeco : hoje}T12:00:00Z`);
      for (let i = 0; i < 740; i++, x.setUTCDate(x.getUTCDate() + 1)) {
        const dia = x.toISOString().slice(0, 10);
        if (dia > ate.dia) break;
        if ((!dias.length || dias.includes(x.getUTCDay())) && !folgas.has(`${x.getUTCMonth() + 1}-${x.getUTCDate()}`)) for (const hora of horasDe(t.horas)) sessoes.push({ dia, hora });
      }
    }
    const nome = limpo(e.lugar, 200), cidade = limpo(e.cidade, 120), uf = e.uf.trim().toUpperCase();
    const prontas = arrumarSessoes(sessoes), vistos = new Set<string>();
    const evento: EventoLido = {
      titulo: limpo(e.titulo, 200), artista: palavras(e.artista) === palavras(e.titulo) ? "" : limpo(e.artista, 120), descricao: e.sinopse.trim().slice(0, 5000),
      classificacao: e.classificacao === "nao_diz" ? null : e.classificacao, duracao: e.duracao_minutos >= 5 && e.duracao_minutos <= 720 ? e.duracao_minutos : null,
      lugar: { id: acharEspaco(nome, cidade, casa.espacos), sala: null, nome, endereco: limpo(e.endereco, 300), cidade, uf: (UFS as readonly string[]).includes(uf) ? uf : "" },
      sessoes: prontas,
      precos: e.precos.filter(p => p.inteira_reais >= 0 && p.inteira_reais <= 100_000).map(p => ({ nome: limpo(p.setor, 120), centavos: Math.round(p.inteira_reais * 100), meia: p.tem_meia && p.inteira_reais > 0, alvo: null, lugares: null }))
        // Dois preços para o mesmo setor: vale o primeiro, e o outro fica dito em "outros".
        .filter(p => { const k = palavras(p.nome); if (vistos.has(k)) return false; vistos.add(k); return true; }),
      outros: limpo(e.outros_precos, 400),
      avisos: [
        ...(passadas.size && !prontas.length ? ["As datas do cartaz já passaram"] : passadas.size ? ["Tirei as datas que já passaram"] : []),
        ...new Set(trocados), ...(todoDia ? ["O cartaz não diz os dias da semana: marquei todos do período"] : []), ...(semPeriodo && !prontas.length ? ["O cartaz não diz de quando até quando"] : []),
      ],
    };
    // A lotação escrita só serve quando há um preço só: com vários setores, ela não diz quantos são de cada um.
    if (evento.precos.length === 1 && e.lugares > 0 && e.lugares <= 200_000) evento.precos[0].lugares = e.lugares;
    return casarSetores(evento, casa);
  });
}

export type PlanoDoEvento = { sessoes: { dia: string; hora: string }[]; ingressos: { setor: { id: string } | { nome: string; lugares: number }; lugares: number; centavos: number; meia: boolean }[]; faltas: string[] };
/** O que "Criar" vai gravar, e o que fica de fora por falta de uma resposta. */
export function planoDoEvento(e: EventoLido, casa: Casa): PlanoDoEvento {
  const faltas: string[] = [], onde = Boolean(e.lugar.id || e.lugar.nome), quais = e.sessoes.filter(s => !s.fora), semHora = quais.filter(s => !s.hora).length;
  const sessoes = onde ? quais.flatMap(s => (s.hora ? [{ dia: s.dia, hora: s.hora }] : [])) : [];
  if (!e.titulo) faltas.push("o nome do evento");
  if (!onde) faltas.push("o lugar");
  if (!quais.length) faltas.push("as datas"); else if (semHora) faltas.push(semHora === quais.length ? "a hora" : `a hora de ${semHora} ${semHora === 1 ? "sessão" : "sessões"}`);
  if (!e.precos.length) faltas.push("o preço");
  const setores = setoresDoEvento(e, casa), ingressos: PlanoDoEvento["ingressos"] = [];
  if (onde) for (const p of e.precos) {
    if (p.alvo === "todos") ingressos.push(...setores.map(s => ({ setor: { id: s.id }, lugares: s.lugares, centavos: p.centavos, meia: p.meia })));
    else if (p.alvo === "novo") { if (p.lugares) ingressos.push({ setor: { nome: p.nome || "Geral", lugares: p.lugares }, lugares: p.lugares, centavos: p.centavos, meia: p.meia }); else faltas.push(e.precos.length > 1 ? `quantos lugares há em ${p.nome || "Geral"}` : "quantos lugares há"); }
    else { const s = setores.find(x => x.id === p.alvo); if (s) ingressos.push({ setor: { id: s.id }, lugares: s.lugares, centavos: p.centavos, meia: p.meia }); else faltas.push(`o setor de ${p.nome || "um dos preços"}`); }
  }
  return { sessoes, ingressos, faltas };
}

const quantos = (n: number, um: string, varios: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;
/** O botão diz o que vai acontecer. */
export function rotuloDeCriar(eventos: readonly EventoLido[], casa: Casa): string {
  if (eventos.length > 1) return `Criar os ${eventos.length} eventos`;
  const n = eventos[0] ? planoDoEvento(eventos[0], casa).sessoes.length : 0;
  return n ? `Criar com ${quantos(n, "sessão", "sessões")}` : "Criar evento";
}
/** "Falta dizer a hora e quantos lugares há em Balcão". */
export function textoDasFaltas(faltas: readonly string[]): string | null {
  return faltas.length ? `Falta dizer ${faltas.length > 1 ? `${faltas.slice(0, -1).join(", ")} e ${faltas.at(-1)}` : faltas[0]}` : null;
}

/** O fuso de um espaço novo, pelo estado. */
export const fusoDoEstado = (uf: string) => (uf === "AC" ? "America/Rio_Branco" : ["AM", "RR", "RO", "MT", "MS"].includes(uf) ? "America/Manaus" : "America/Sao_Paulo");
/** O mesmo espaço novo em mais de um evento do cartaz (a programação do mês) é criado uma vez só. */
export const chaveDoLugar = (l: EventoLido["lugar"]) => l.id ?? `novo ${palavras(l.nome)} ${palavras(l.cidade)}`;
export const chaveDoSetor = palavras;

/**
 * Uma resposta vale para os outros eventos do mesmo cartaz quando é sobre a mesma casa: trocar o lugar de um troca o de todos que estavam nele, e dizer quantos lugares há
 * num setor novo responde para todos que ainda não sabiam.
 */
export function mudarEvento(eventos: readonly EventoLido[], i: number, novo: EventoLido, casa: Casa): EventoLido[] {
  const antes = eventos[i], era = chaveDoLugar(antes.lugar), mudouOLugar = JSON.stringify(antes.lugar) !== JSON.stringify(novo.lugar);
  const certo = mudouOLugar && (era !== chaveDoLugar(novo.lugar) || antes.lugar.sala !== novo.lugar.sala) ? casarSetores(novo, casa) : novo;
  return eventos.map((e, k) => {
    if (k === i) return certo;
    if (chaveDoLugar(e.lugar) !== era) return e;
    if (mudouOLugar) { const x = { ...e, lugar: novo.lugar }; return certo === novo ? x : casarSetores(x, casa); }
    if (novo.lugar.id) return e;
    return { ...e, precos: e.precos.map(p => (p.lugares === null && p.alvo === "novo" ? { ...p, lugares: novo.precos.find(o => o.alvo === "novo" && palavras(o.nome) === palavras(p.nome))?.lugares ?? null } : p)) };
  });
}

/** O tipo pelo começo do arquivo, não pelo nome nem pelo que o navegador disse. */
export function tipoDaImagem(b: Uint8Array): "image/webp" | "image/jpeg" | "image/png" | null {
  const em = (de: number, bytes: readonly number[]) => bytes.every((x, i) => b[de + i] === x);
  return em(0, [0xff, 0xd8, 0xff]) ? "image/jpeg" : em(0, [0x89, 0x50, 0x4e, 0x47]) ? "image/png" : em(0, [0x52, 0x49, 0x46, 0x46]) && em(8, [0x57, 0x45, 0x42, 0x50]) ? "image/webp" : null;
}
