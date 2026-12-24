// Os pedidos pelo chat (Luan, 23/12/2026: na Ticketeria, sem janelas): achar uma compra ("a compra da Ana Souza"), recortar a lista ("pagas de ontem",
// "compras do Macbeth"), reenviar os ingressos e pedir o reembolso. Nada disso se desfaz (um e-mail, um estorno), então TODA ação só abre o cartão com a
// confirmação: quem executa é o segundo passo, nunca a frase. As datas daqui são do passado ("sexta" é a última sexta), ao contrário das da Programação.
// Só lógica, sem banco nem tela. A IA (pedidos-ia.ts) entra no que este leitor não resolve, e passa por `daIA`. Testes: tests/ticketeria-chat-dos-pedidos.test.ts.

import { acharEvento, normalizar, somarDias } from "@/lib/ticketeria/assistente";
import { acharCitado, type Pergunta } from "@/lib/ticketeria/chat-dos-cupons";
import { comandoDoRascunho } from "@/lib/ticketeria/extrair-evento";

export type SituacaoDoRecorte = "todas" | "pagas" | "aguardando" | "canceladas";
/** `de` e `ate`: dias (AAAA-MM-DD, em Brasília), os dois incluídos. */
export type RecorteDosPedidos = { situacao: SituacaoDoRecorte; evento: string | null; sessao: string | null; de: string | null; ate: string | null; busca: string | null };
export type AcaoNoPedido = "abrir" | "reenviar" | "reembolsar";
export type SessaoDosPedidos = { id: string; evento: string; dia: string; hora: string; rotulo: string };
export type ContextoDosPedidos = {
  eventos: readonly { id: string; titulo: string }[]; sessoes: readonly SessaoDosPedidos[]; recorte: RecorteDosPedidos; hoje: string;
  /** Há uma compra aberta no cartão. */ aberta: boolean; /** O cartão está pedindo confirmação. */ confirmando: boolean;
  /** A pessoa pediu uma ação sem dizer de qual compra: a próxima frase diz. */ espera: AcaoNoPedido | null;
};
export type EntendidoNosPedidos =
  | { tipo: "sim" } | { tipo: "nao" }
  /** `busca` null = a compra aberta. `sobra`: o que foi pedido e não dá para fazer. */
  | { tipo: "compra"; acao: AcaoNoPedido; busca: string | null; onde: RecorteDosPedidos; sobra: string }
  | { tipo: "recorte"; recorte: RecorteDosPedidos }
  | { tipo: "secao"; secao: "resumo" | "reembolsos" }
  | { tipo: "qual"; acao: AcaoNoPedido }
  | ({ tipo: "duvida" } & Pergunta);

export const SEM_RECORTE: RecorteDosPedidos = { situacao: "todas", evento: null, sessao: null, de: null, ate: null, busca: null };
export const temRecorte = (r: RecorteDosPedidos) => r.evento !== null || r.sessao !== null || r.de !== null || r.ate !== null || r.busca !== null || r.situacao === "canceladas";

const DIAS = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];
const MESES = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const SEMANA = `(${DIAS.join("|")})(?:-feira| feira)?`;
const MES = `(${MESES.join("|")})`;
const diaDaSemana = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
const dois = (n: number) => String(n).padStart(2, "0");
const existe = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T12:00:00Z`)) && new Date(`${d}T12:00:00Z`).toISOString().slice(0, 10) === d;
const fimDoMes = (ano: number, mes: number) => new Date(Date.UTC(ano, mes, 0, 12)).toISOString().slice(0, 10);

/** O dia já passado (ou hoje) que o trecho diz: "ontem", "sexta", "dia 20", "20/12", "20 de dezembro". */
function diaPassado(t: string, hoje: string): string | null {
  if (/^hoje$/.test(t)) return hoje;
  if (/^ontem$/.test(t)) return somarDias(hoje, -1);
  if (/^anteontem$/.test(t)) return somarDias(hoje, -2);
  const semana = t.match(new RegExp(`^${SEMANA}( passad[oa])?$`));
  if (semana) { const atras = (diaDaSemana(hoje) - DIAS.indexOf(semana[1]) + 7) % 7; return somarDias(hoje, -(semana[2] && atras === 0 ? 7 : atras)); }
  const [ano, mes, dia] = hoje.split("-").map(Number);
  const barra = t.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/) ?? t.match(new RegExp(`^(\\d{1,2}) de ${MES}(?: de (\\d{4}))?$`));
  if (barra) {
    const m = /^\d+$/.test(barra[2]) ? Number(barra[2]) : MESES.indexOf(barra[2]) + 1;
    const escrito = barra[3] ? Number(barra[3].length === 2 ? `20${barra[3]}` : barra[3]) : null;
    const d = `${escrito ?? ano}-${dois(m)}-${dois(Number(barra[1]))}`;
    if (!existe(d)) return null;
    return escrito || d <= hoje ? d : `${ano - 1}${d.slice(4)}`;
  }
  const so = t.match(/^dia (\d{1,2})$/);
  if (so) {
    const n = Number(so[1]);
    const d = n <= dia ? `${ano}-${dois(mes)}-${dois(n)}` : mes === 1 ? `${ano - 1}-12-${dois(n)}` : `${ano}-${dois(mes - 1)}-${dois(n)}`;
    return existe(d) ? d : null;
  }
  return null;
}

const DIA = `(hoje|anteontem|ontem|${SEMANA.replace("(", "(?:")}(?: passad[oa])?|\\d{1,2}\\/\\d{1,2}(?:\\/\\d{2,4})?|\\d{1,2} de ${MES.replace("(", "(?:")}(?: de \\d{4})?|dia \\d{1,2})`;

/** O período de compra que a frase cita, com o trecho lido. `erro`: um dia que não existe. */
export function lerPeriodo(f: string, hoje: string): { de: string; ate: string; trecho: string } | { erro: string } | null {
  const [ano, mes] = hoje.split("-").map(Number);
  const segunda = somarDias(hoje, -((diaDaSemana(hoje) + 6) % 7));
  const fixo = (re: RegExp, de: string, ate: string) => { const m = f.match(re); return m ? { de, ate, trecho: m[0] } : null; };
  const n = f.match(/\b(?:n?[oa]s\s+)?ultim[oa]s\s+(\d{1,3}|dois|duas|tres|sete|quinze|trinta)\s+(dias|semanas|meses)\b/);
  if (n) {
    const q = Number({ dois: 2, duas: 2, tres: 3, sete: 7, quinze: 15, trinta: 30 }[n[1]] ?? n[1]) * (n[2] === "dias" ? 1 : n[2] === "semanas" ? 7 : 30);
    return { de: somarDias(hoje, -(q - 1)), ate: hoje, trecho: n[0] };
  }
  const sabado = somarDias(hoje, -((diaDaSemana(hoje) + 1) % 7));
  const pronto = fixo(/\b(?:n?[ao]\s+|d[ao]\s+)?semana passada\b/, somarDias(segunda, -7), somarDias(segunda, -1)) ?? fixo(/\b(?:[nd]?est[ae]|[nd]?ess[ae]|a)\s+semana\b/, segunda, hoje)
    ?? fixo(/\b(?:n[oe]s?[st]?e?\s+|d[oe]s?[st]?e?\s+)?(?:ultimo\s+)?(?:fim|final) de semana(?: passado)?\b/, sabado, somarDias(sabado, 1) > hoje ? hoje : somarDias(sabado, 1))
    ?? fixo(/\b(?:n?o\s+|do\s+)?mes passado\b/, `${mes === 1 ? ano - 1 : ano}-${dois(mes === 1 ? 12 : mes - 1)}-01`, fimDoMes(mes === 1 ? ano - 1 : ano, mes === 1 ? 12 : mes - 1))
    ?? fixo(/\b(?:[nd]?est[e]|[nd]?ess[e])\s+mes\b/, `${hoje.slice(0, 7)}-01`, hoje) ?? fixo(/\b(?:[nd]?est[e]|[nd]?ess[e])\s+ano\b/, `${ano}-01-01`, hoje);
  if (pronto) return pronto;
  const faixa = f.match(new RegExp(`\\b(?:de|entre|do)\\s+(?:o\\s+)?${DIA}\\s+(?:a|ate|e|ao)\\s+(?:o\\s+)?${DIA}\\b`));
  if (faixa) {
    const de = diaPassado(faixa[1], hoje), ate = diaPassado(faixa[2], hoje);
    if (!de || !ate) return { erro: faixa[0] };
    return { de: de <= ate ? de : ate, ate: de <= ate ? ate : de, trecho: faixa[0] };
  }
  const desde = f.match(new RegExp(`\\b(?:desde|a partir d[eoa])\\s+(?:[oa]\\s+)?${DIA}`));
  if (desde) { const de = diaPassado(desde[1], hoje); return de ? { de, ate: hoje, trecho: desde[0] } : { erro: desde[0] }; }
  const um = f.match(new RegExp(`\\b(?:n[oa]\\s+|d[eoa]\\s+|em\\s+)?${DIA}(?![\\p{L}\\p{N}])`, "u"));
  if (um) { const d = diaPassado(um[1], hoje); return d ? { de: d, ate: d, trecho: um[0] } : { erro: um[1] }; }
  const doMes = f.match(new RegExp(`\\b(?:em|de|no mes de)\\s+${MES}\\b`));
  if (doMes) { const m = MESES.indexOf(doMes[1]) + 1; const a = m <= mes ? ano : ano - 1; const fim = fimDoMes(a, m); return { de: `${a}-${dois(m)}-01`, ate: fim > hoje ? hoje : fim, trecho: doMes[0] }; }
  return null;
}

/** A sessão citada ("a sessão de sexta", "sessão do dia 28 às 20h"), entre as que existem: a próxima, ou a última que passou. */
function lerSessao(f: string, ctx: ContextoDosPedidos, evento: string | null): { ids: SessaoDosPedidos[]; trecho: string } | null {
  const m = f.match(new RegExp(`\\bsess(?:ao|oes)\\s+(?:d[eoa]s?\\s+)?(?:${DIA.slice(1, -1)}|amanha|depois de amanha)?(?:\\s*(?:as|a|das)?\\s*(\\d{1,2})(?:h(\\d{2})?|:(\\d{2})))?`));
  if (!m) return null;
  const trecho = m[0].trim();
  const disso = ctx.sessoes.filter(s => !evento || s.evento === evento);
  const semana = trecho.match(new RegExp(`\\b${SEMANA}`)), num = trecho.match(/\b(\d{1,2})\/(\d{1,2})/), porNome = trecho.match(new RegExp(`(\\d{1,2}) de ${MES}`)), so = trecho.match(/\bdia (\d{1,2})\b/);
  const relativo = /depois de amanha/.test(trecho) ? 2 : /amanha/.test(trecho) ? 1 : /anteontem/.test(trecho) ? -2 : /ontem/.test(trecho) ? -1 : /hoje/.test(trecho) ? 0 : null;
  const hora = m[1] ? `${dois(Number(m[1]))}:${m[2] ?? m[3] ?? ""}` : null;
  let achadas = disso.filter(s => (!hora || s.hora.startsWith(hora)) && (semana ? diaDaSemana(s.dia) === DIAS.indexOf(semana[1]) : num ? s.dia.slice(5) === `${dois(Number(num[2]))}-${dois(Number(num[1]))}`
    : porNome ? s.dia.slice(5) === `${dois(MESES.indexOf(porNome[2]) + 1)}-${dois(Number(porNome[1]))}` : so ? s.dia.slice(8) === dois(Number(so[1])) : relativo !== null ? s.dia === somarDias(ctx.hoje, relativo) : hora !== null));
  if (semana || so) {
    const futuras = achadas.filter(s => s.dia >= ctx.hoje).sort((a, b) => a.dia.localeCompare(b.dia)), passadas = achadas.filter(s => s.dia < ctx.hoje).sort((a, b) => b.dia.localeCompare(a.dia));
    const escolhido = (futuras[0] ?? passadas[0])?.dia;
    achadas = achadas.filter(s => s.dia === escolhido);
  }
  return semana || num || porNome || so || relativo !== null || hora ? { ids: achadas, trecho } : null;
}

// O que pode sobrar sem mudar o pedido. O resto da frase é o nome de quem comprou.
const MIUDEZAS = new Set(("a o as os um uma e ou de do da dos das em no na nos nas com que para pra pro pros pras por pelo pela ao aos se so apenas somente me meu minha meus minhas eu nos "
  + "mostre mostra mostrar mostrem ver veja lista liste listar filtre filtra procure procura procurar ache acha achar encontre encontra encontrar busque busca buscar pesquise abra abre abrir cade onde esta estao ficou qual quais quem como quando ja "
  + "compra compras comprou compraram comprei pedido pedidos venda vendas vendi vendeu vendemos vendido vendidos vendida vendidas quanto quantos quanta quantas total faturei faturamento foi foram fez fizeram feita feitas feito feitos detalhe detalhes "
  + "ingresso ingressos bilhete bilhetes entrada entradas ticket tickets email e-mail mail emails pdf qr code link codigo numero nome chamado chamada cliente comprador compradora pessoa pessoas dono dona senhor senhora sr sra "
  + "quero queria preciso pode poderia por favor porfavor faz faca fazer de novo novo nova novamente outra outro vez mais tambem agora ai la ela ele dela dele esse essa este esta isso desse dessa deste desta dinheiro valor reembolso peca pede pedir da dar manda mande mandar envie envia enviar "
  + "recebeu recebi chegou nao ainda tem ter tudo todo toda todos todas segunda via sim ok reenvie saiu sai caiu deu certo voltou").split(" "));

// Palavras de tempo ou de lugar que sobraram: o leitor não entendeu esse pedaço, e ele não é o nome de ninguém.
const NAO_E_NOME = /^(?:dias?|semanas?|mes|meses|ano|anos|hora|horas|quinzena|feriado|manha|tarde|noite|primeir[oa]|segund[oa]|ultim[oa]s?|sessao|sessoes|evento|eventos|lugar|lugares|assento|fileira|setor|cupom|cupons)$/;
/** Um nome vem inteiro na frase ("Ana de Souza"): palavras soltas, catadas de pontos diferentes, não são um nome. */
const seguidas = (palavras: readonly string[], f: string) => palavras.length < 2 || new RegExp(`(?<![\\p{L}\\p{N}])${palavras.join("\\s+(?:(?:d[aeo]s?|e)\\s+)?")}(?![\\p{L}\\p{N}])`, "u").test(f);

const REENVIAR = /\b(?:re-?envi\w*|reemit\w*|segunda via)\b|\b(?:mand[ae]r?|envi[ae]r?)\b(?=.*\b(?:ingressos?|bilhetes?|tickets?|e-?mail|pdf|qr)\b)|\bnao\s+(?:recebeu|chegou|chegaram)\b/;
const REEMBOLSAR = /\b(?:reembols(?:e|ar|a|em|o)|estorn(?:e|ar|a|em|o)|devolv\w*|devolucao|cancel(?:e|ar|a|em))\b/;
const EM_PARTE = /\b(?:metade|parte|parcial\w*)\b(?:\s+d[oa]\s+(?:valor|dinheiro|compra))?|(?:r\$\s*)?\b\d+(?:[.,]\d+)?\s*(?:reais|%)|r\$\s*\d+(?:[.,]\d+)?|\bso\s+(?:um|1|uma)\b(?:\s+(?:dos\s+)?ingressos?)?|\b(?:um|1|2|dois)\s+(?:dos\s+)?ingressos?\b/;
const SITUACOES: [RegExp, SituacaoDoRecorte][] = [
  [/\bnao\s+(?:foram?\s+)?(?:pag\w+)\b|\b(?:em\s+)?aguardando\b(?:\s+(?:o\s+)?pagamento)?|\bpendentes?\b|\bem\s+aberto\b|\bfalta(?:m|ndo)?\s+pagar\b/, "aguardando"],
  [/\b(?:cancelad|reembolsad|estornad|devolvid)[oa]s?\b/, "canceladas"], [/\b(?:pag[oa]s?|pagou|pagaram|aprovad[oa]s?|confirmad[oa]s?)\b/, "pagas"],
];

/** O que a frase pede em Pedidos; null quando este leitor não entende (aí vai à IA). */
export function entenderNosPedidos(frase: string, ctx: ContextoDosPedidos): EntendidoNosPedidos | null {
  const original = frase.normalize("NFC").replace(/\s+/g, " ").trim();
  const f = normalizar(original).trim().replace(/[.!]+$/, "");
  if (!f) return null;

  if (ctx.confirmando) {
    const comando = comandoDoRascunho(f);
    if (comando === "criar" || /^(?:(?:sim|pode|ok|isso)[, ]*)*(?:pode\s+)?(?:(?:re)?envi[ae]r?|mand[ae]r?|devolv[ae]r?|reembols[ae]r?|tent[ae]r?(?:\s+de\s+novo)?|pode|ir)(?:\s+(?:o\s+link|os\s+ingressos))?$/.test(f)) return { tipo: "sim" };
    if (comando === "descartar" || /^(?:nao|volt[ae]r?|deixa|deixa quieto|melhor nao|nao precisa|para|espera)$/.test(f)) return { tipo: "nao" };
  }
  if (/^(?:mostr\w*\s+)?(?:tod[oa]s|tudo)(?:\s+(?:as\s+|os\s+)?(?:compras|pedidos))?$|^limp\w*(?:\s+(?:o\s+)?filtro)?$/.test(f)) return { tipo: "recorte", recorte: SEM_RECORTE };
  if (/\b(?:mud|troc|troqu|corrij|corrig|alter|atualiz)\w*\b.*\be-?mail\b|\be-?mail\b.*\berrad[oa]\b/.test(f)) return { tipo: "duvida", pergunta: "O e-mail da compra não muda: os ingressos e o reembolso dependem dele. Abra a compra e mande à pessoa o endereço da página do pedido.", opcoes: [] };
  if (/\b(?:mud|troc|troqu|alter|pass)\w*\b.*\b(?:lugar|assento|cadeira|poltrona|fileira|sessao)\b/.test(f)) return { tipo: "duvida", pergunta: "O lugar e a sessão não mudam depois da compra. Dá para pedir o reembolso, e a pessoa compra de novo no lugar certo.", opcoes: ctx.aberta ? [{ rotulo: "Pedir o reembolso", frase: "peça o reembolso" }] : [] };
  if (/^(?:(?:me\s+)?mostr\w*|ver|veja|list\w*|quais)?\s*(?:foram\s+)?(?:os\s+)?(?:pedidos\s+de\s+)?reembolsos$/.test(f)) return { tipo: "secao", secao: "reembolsos" };

  let resto = f;
  const gastar = (trecho: string) => { const i = resto.indexOf(trecho); if (i >= 0 && trecho) resto = `${resto.slice(0, i)} ${resto.slice(i + trecho.length)}`; };
  const tirar = (re: RegExp) => { const m = resto.match(re); if (m) gastar(m[0]); return m; };

  // ─── Quem comprou, quando dito sem dúvida: o e-mail ou um código com número. ───
  const exato = tirar(/[^\s@,;<>]+@[^\s@,;<>]+\.[a-z]{2,}/)?.[0] ?? tirar(/(?<![\p{L}\p{N}])(?=[a-z]*\d)(?:[a-hj-np-z2-9]{10}|[a-hj-np-z2-9]{8})(?![\p{L}\p{N}])/u)?.[0].toUpperCase() ?? null;

  // Uma pergunta ("o reembolso da Ana já saiu?") só abre a compra.
  const pergunta = /\?$/.test(f) || /^(?:cade|onde|qual|como|quando|sera|ja)\b/.test(f);
  resto = resto.replace(/\?+$/, "");
  const reenviar = REENVIAR.test(resto), reembolsar = !reenviar && REEMBOLSAR.test(resto);
  const acao: AcaoNoPedido = pergunta && !/\bnao\s+(?:recebeu|chegou)/.test(f) ? "abrir" : reenviar ? "reenviar" : reembolsar ? "reembolsar" : "abrir";
  const plural = /\b(?:compras|pedidos|vendas|vendi|vendeu|vendemos|quant[oa]s?|faturei|faturamento|compraram|list\w*|quem)\b/.test(resto);
  let sobra = "";
  if (reembolsar) { const parte = tirar(EM_PARTE); if (parte) sobra = parte[0].trim(); }
  if (reenviar) tirar(new RegExp(REENVIAR.source.split("|\\bnao")[0])); else if (reembolsar) tirar(REEMBOLSAR);
  if (acao !== "abrir" && /\b(?:tod[oa]s|todo mundo|geral)\b(?!\s+(?:os\s+)?(?:ingressos|bilhetes))/.test(resto)) {
    return { tipo: "duvida", pergunta: acao === "reembolsar" ? "O reembolso é de uma compra por vez. De quem é a primeira?" : "Reenvio os ingressos de uma compra por vez. De quem é a primeira?", opcoes: [{ rotulo: "Ver as pagas", frase: "compras pagas" }] };
  }

  // ─── Onde: evento, sessão, situação e período. Com uma ação ou uma compra só, "do João" é gente: o evento precisa vir com o nome inteiro. ───
  const citado = plural && acao === "abrir" ? acharCitado(resto, ctx.eventos) : null;
  const inteiro = citado ? null : acharEvento(resto, ctx.eventos);
  const evento = citado?.item.id ?? inteiro?.id ?? null;
  if (citado) gastar(citado.trecho); else if (inteiro) { const t = normalizar(inteiro.titulo).trim(); gastar(resto.includes(t) ? t : t.replace(/^(?:o|a|os|as)\s+/, "")); }
  const sessoes = lerSessao(resto, ctx, evento);
  if (sessoes) {
    gastar(sessoes.trecho);
    if (sessoes.ids.length !== 1) return { tipo: "duvida", pergunta: sessoes.ids.length ? "Há mais de uma sessão assim. Qual?" : "Não achei essa sessão.", opcoes: sessoes.ids.slice(0, 5).map(s => { const t = ctx.eventos.find(e => e.id === s.evento)?.titulo ?? "evento"; return { rotulo: `${t}, ${s.dia.slice(8)}/${s.dia.slice(5, 7)} às ${s.hora}`, frase: `compras da sessão do ${s.dia.slice(8)}/${s.dia.slice(5, 7)} às ${s.hora} de ${t}` }; }) };
  }
  let situacao: SituacaoDoRecorte | null = null;
  if (acao === "abrir") for (const [re, qual] of SITUACOES) if (tirar(re)) { situacao = qual; break; }
  const periodo = lerPeriodo(resto, ctx.hoje);
  if (periodo && "erro" in periodo) return { tipo: "duvida", pergunta: `“${periodo.erro}” não existe no calendário. De qual dia?`, opcoes: [{ rotulo: "Hoje", frase: "compras de hoje" }, { rotulo: "Ontem", frase: "compras de ontem" }] };
  if (periodo) gastar(periodo.trecho);

  // ─── O que sobra é o nome de quem comprou ───
  const palavras = (resto.match(/[\p{L}\p{N}'’\-]+/gu) ?? []).filter(p => !MIUDEZAS.has(p));
  if (!exato && (palavras.length > 4 || palavras.some(p => /\d/.test(p) || NAO_E_NOME.test(p)) || !seguidas(palavras, f))) return null;
  // Um nome solto ("Ana Souza") vale; numa frase que não fala de compra nenhuma, as palavras não são um nome.
  const soNome = f.split(/\s+/).every(p => palavras.includes(p) || /^(?:d[aeo]s?|e|[oa])$/.test(p));
  const falaDeCompra = plural || /\b(?:compra|pedido|venda|ingressos?|bilhetes?|reembolso|comprou|comprador\w*|cliente|procur\w*|busc\w*|busqu\w*|ach\w*|encontr\w*|cade|abr\w*)\b/.test(f);
  if (!exato && palavras.length > 0 && acao === "abrir" && !soNome && !falaDeCompra) return null;
  const nome = palavras.join(" ");
  const busca = exato ?? (nome.length >= 2 ? nome : null);
  const onde: RecorteDosPedidos = { situacao: situacao ?? "todas", evento, sessao: sessoes?.ids[0].id ?? null, de: periodo?.de ?? null, ate: periodo?.ate ?? null, busca };
  const vazio = situacao === null && !evento && !sessoes && !periodo;

  if (acao !== "abrir") {
    if (busca || !vazio) return { tipo: "compra", acao, busca: busca ?? "", onde, sobra };
    return ctx.aberta ? { tipo: "compra", acao, busca: null, onde: SEM_RECORTE, sobra } : { tipo: "qual", acao };
  }
  if (busca && !plural) return { tipo: "compra", acao: ctx.espera ?? "abrir", busca, onde, sobra: "" };
  if (busca) return { tipo: "recorte", recorte: onde };
  if (vazio) {
    if (/\b(?:quant[oa]s?|vendi|vendemos|faturei|faturamento|total)\b/.test(f)) return { tipo: "secao", secao: "resumo" };
    return /^(?:(?:mostr\w*|ver|list\w*)\s+)?(?:as\s+|os\s+)?(?:compras|pedidos|vendas)$/.test(f) ? { tipo: "recorte", recorte: SEM_RECORTE } : null;
  }
  // "Quanto vendi ontem?" conta o que foi pago. Só a situação ("as pagas") recorta em cima do que já está na tela.
  const pagas = situacao ?? (/\b(?:vendi|vendeu|vendemos|faturei|faturamento)\b/.test(f) ? "pagas" : null);
  if (pagas && !evento && !sessoes && !periodo) return { tipo: "recorte", recorte: { ...ctx.recorte, situacao: pagas } };
  return { tipo: "recorte", recorte: { ...onde, situacao: pagas ?? "todas" } };
}

/** A compra é a procurada? Pelo código, pelo e-mail ou pelo nome ("ana sou" acha "Ana Souza"; acento não conta). */
export function casaComABusca(c: { codigo: string; comprador_nome: string; comprador_email: string }, busca: string): boolean {
  const b = normalizar(busca).trim();
  if (!/[\p{L}\p{N}]/u.test(b)) return !b;
  const email = normalizar(c.comprador_email);
  if (b.includes("@")) return email.includes(b);
  if (normalizar(c.codigo) === b.replace(/[\s-]/g, "")) return true;
  const nome = normalizar(c.comprador_nome).split(/[^\p{L}\p{N}]+/u);
  if (b.split(/[^\p{L}\p{N}]+/u).filter(Boolean).every(p => nome.some(n => (p.length >= 3 ? n.startsWith(p) : n === p)))) return true;
  return b.length >= 4 && !b.includes(" ") && email.split("@")[0].includes(b);
}

const dm = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;
/** O recorte em poucas palavras, para a etiqueta do chat: "Pagas · Macbeth · 22/12". */
export function recorteEmTexto(r: RecorteDosPedidos, ctx: Pick<ContextoDosPedidos, "eventos" | "sessoes">): string | null {
  const s = ctx.sessoes.find(x => x.id === r.sessao);
  const evento = r.evento ?? s?.evento;
  return [
    { todas: null, pagas: "Pagas", aguardando: "Aguardando", canceladas: "Canceladas" }[r.situacao], ctx.eventos.find(e => e.id === evento)?.titulo, s ? `sessão ${dm(s.dia)} às ${s.hora}` : null,
    r.de && r.ate ? (r.de === r.ate ? dm(r.de) : `${dm(r.de)} a ${dm(r.ate)}`) : null, r.busca ? `“${r.busca}”` : null,
  ].filter(Boolean).join(" · ") || null;
}

/** As sessões da tela, com o dia e a hora lidos do texto que ela já mostra ("Sábado, 21/11/2026 às 20:00"). */
export function sessoesDosPedidos(sessoes: readonly { id: string; evento_id?: string; quando: string }[]): SessaoDosPedidos[] {
  return sessoes.flatMap(s => { const m = s.quando.match(/(\d{2})\/(\d{2})\/(\d{4}) às (\d{2}:\d{2})/); return m && s.evento_id ? [{ id: s.id, evento: s.evento_id, dia: `${m[3]}-${m[2]}-${m[1]}`, hora: m[4], rotulo: s.quando }] : []; });
}

// ─── A compra aberta ────────────────────────────────────────────────────────

export type CompraNoCartao = { situacao: string; total_centavos: number; email: string; ingressos: readonly { usado: boolean; cancelado: boolean; titular?: string | null }[]; reembolsoFalhou: string | null };

/** Por que não dá para pedir o reembolso desta compra; null = dá para tentar (o prazo de 7 dias quem confere é o servidor). */
export function impedimentoDoReembolso(c: CompraNoCartao): string | null {
  if (c.situacao === "cancelado") return "Esta compra já está cancelada.";
  if (c.situacao !== "pago") return "Esta compra ainda não foi paga: não há o que devolver.";
  if (c.total_centavos <= 0) return "Esta compra foi gratuita: não há o que devolver.";
  if (c.ingressos.some(i => i.usado)) return "Um ingresso desta compra já foi usado na entrada, então o reembolso não sai por aqui.";
  if (c.ingressos.some(i => i.titular)) return "Um ingresso desta compra foi passado para outra pessoa, então o reembolso não sai por aqui.";
  return null;
}

export function impedimentoDoReenvio(c: CompraNoCartao): string | null {
  if (c.situacao === "cancelado") return "Esta compra está cancelada: os ingressos não valem mais.";
  if (c.situacao !== "pago") return "Esta compra ainda não foi paga: os ingressos saem quando o pagamento cair.";
  return c.ingressos.some(i => !i.cancelado && !i.titular) ? null : "Todos os ingressos desta compra foram passados para outras pessoas.";
}

// ─── A resposta da IA ───────────────────────────────────────────────────────

export type RespostaDaIADosPedidos = { /** Só com acao "montar". */ ordem?: string[]; trazer?: string; acao: "abrir" | "reenviar" | "reembolsar" | "recorte" | "montar" | "fora"; busca: string | null; evento: string | null; sessao: string | null; situacao: SituacaoDoRecorte; de: string | null; ate: string | null; nao_da: string | null };

/** O pedido lido pela IA, conferido contra o que existe. Uma ação sem compra dita vale para a aberta, e sempre passa pela confirmação. */
export function daIADosPedidos(r: RespostaDaIADosPedidos, ctx: ContextoDosPedidos): EntendidoNosPedidos | null {
  if (r.acao === "fora" || r.acao === "montar") return null;
  const dia = (d: string | null) => (d && existe(d) && d <= ctx.hoje ? d : null);
  const busca = r.busca?.trim().slice(0, 80) || null;
  const de = dia(r.de), ate = dia(r.ate) ?? (de ? ctx.hoje : null);
  const onde: RecorteDosPedidos = { situacao: r.situacao, evento: ctx.eventos.some(e => e.id === r.evento) ? r.evento : null, sessao: ctx.sessoes.some(s => s.id === r.sessao) ? r.sessao : null, de: de && ate && de > ate ? ate : de, ate, busca };
  const semNada = !temRecorte(onde) && onde.situacao === "todas";
  if (r.acao === "recorte") return semNada ? null : { tipo: "recorte", recorte: onde };
  const sobra = r.nao_da?.trim().slice(0, 160) ?? "";
  if (busca) return { tipo: "compra", acao: r.acao, busca, onde, sobra };
  if (r.acao === "abrir") return semNada ? null : { tipo: "recorte", recorte: onde };
  return ctx.aberta ? { tipo: "compra", acao: r.acao, busca: null, onde: SEM_RECORTE, sobra } : { tipo: "qual", acao: r.acao };
}

/** O recorte que o navegador mandou, conferido campo a campo; null se algo não faz sentido. */
export function lerRecorteRecebido(bruto: unknown): RecorteDosPedidos | null {
  if (!bruto || typeof bruto !== "object") return null;
  const r = bruto as Record<string, unknown>;
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const ou = (v: unknown, vale: (t: string) => boolean): string | null | undefined => (v === null || v === undefined ? null : typeof v === "string" && vale(v) ? v : undefined);
  const situacao = (["todas", "pagas", "aguardando", "canceladas"] as const).find(s => s === r.situacao);
  const evento = ou(r.evento, t => UUID.test(t)), sessao = ou(r.sessao, t => UUID.test(t)), de = ou(r.de, existe), ate = ou(r.ate, existe), busca = ou(r.busca, t => t.trim().length > 0 && t.length <= 80);
  return situacao && evento !== undefined && sessao !== undefined && de !== undefined && ate !== undefined && busca !== undefined ? { situacao, evento, sessao, de, ate, busca } : null;
}
