// O chat da página do evento ("tudo vira chat", dono, 18/12/2026: sem janelas na Ticketeria). A frase vira uma ação sobre o evento
// (nome, artista, classificação, descrição, imagem, publicar, cancelar, apagar) ou sobre as sessões (criar, mudar, portas, fim,
// cancelar, apagar). Só lógica, sem banco: quem grava é components/ticketeria/ChatDoEvento.tsx. Testes: tests/ticketeria-chat-do-evento.test.ts.

import { pedeDivulgacao } from "@/lib/ticketeria/divulgar";
import { acharEvento, lerDia, lerHora, normalizar } from "@/lib/ticketeria/assistente";
import { aplicarForma, lerPedidoDeForma } from "@/lib/ticketeria/chat-da-forma";
import { extrairEvento } from "@/lib/ticketeria/extrair-evento";
import { partesNoFuso } from "@/lib/ticketeria/eventos";

export type SessaoDoChat = { id: string; local_id: string; inicio: string; cancelada: boolean; fuso: string };
export type LocalDoChat = { id: string; titulo: string; fuso: string; arquivado: boolean; cidade?: string | null; uf?: string | null };
type Hora = string | null;

export type AcaoDoEvento =
  | { tipo: "renomear"; titulo: string }
  | { tipo: "artista"; artista: string | null }
  | { tipo: "classificacao"; classificacao: string | null }
  | { tipo: "descricao"; descricao: string | null }
  | { tipo: "imagem"; imagem: string | null }
  | { tipo: "situacao"; situacao: "publicado" | "rascunho" }
  | { tipo: "cancelar-evento" }
  | { tipo: "apagar-evento" }
  | { tipo: "sessoes-novas"; dias: string[]; hora: string; local: string; portas: Hora; fim: Hora }
  | { tipo: "mudar-sessao"; sessao: string; dia: string | null; hora: Hora; local: string | null; portas: Hora; fim: Hora }
  | { tipo: "cancelar-sessao"; sessao: string; cancelar: boolean }
  | { tipo: "apagar-sessao"; sessao: string };

export type Contexto = { sessoes: readonly SessaoDoChat[]; locais: readonly LocalDoChat[]; /** A sessão em que o chat está (o "Editar" da linha). */ foco: string | null; hoje: string; /** A descrição de hoje, para “deixe em negrito…”. */ descricao?: string | null };

const diaDa = (s: SessaoDoChat) => partesNoFuso(s.inicio, s.fuso).dia;
const PORTAS = /\bportas?\b[^,;]*/;
const FIM = /\b(?:fim|termin\w*|acab\w*|ate as)\b[^,;]*/;

/** O que se abre na própria página do evento, já preenchido: uma pergunta para quem compra, o preço dinâmico ou as peças de divulgação. Null = não é disso que a frase fala. */
export type AbrirNaPagina = { tipo: "pergunta"; /** O que perguntar, como vai aparecer. */ texto: string } | { tipo: "preco-dinamico" }
  | { tipo: "divulgar"; /** O que a frase pede às peças de divulgação. */ quer: NonNullable<ReturnType<typeof pedeDivulgacao>> };
export function abreNaPagina(frase: string): AbrirNaPagina | null {
  const original = frase.normalize("NFC").replace(/\s+/g, " ").trim(), f = normalizar(original);
  if (/\bprecos?\s+dinamicos?\b/.test(f) && !/^(?:o\s+que|como|por\s?que|qual|quais|quanto|vale|devo|me\s+explique)\b/.test(f)) return { tipo: "preco-dinamico" };
  if (/\bperguntas?\s+frequentes\b|\bfaq\b/.test(f)) return null;
  const pede = /^(?:quero\s+|preciso\s+)?(?:pergunt(?:e|ar)\b|(?:cri|adicion|inclu|coloc|ponh|poe|faz|faca|nova|mais)[a-z]*\s+(?:uma?\s+|a\s+|outra\s+|nova\s+)*pergunta\b|pergunta\s+nova\b|nova\s+pergunta\b)/.exec(f);
  if (!pede) { const quer = pedeDivulgacao(original); return quer && { tipo: "divulgar", quer }; }
  const texto = original.slice(pede[0].length)
    .replace(/^\s*(?:(?:para|pra|a|ao?s?)\s+)?(?:(?:cada\s+)?(?:quem\s+(?:compra|for comprar|vai comprar)|compradora?e?s?|p[úu]blico|pessoas?|clientes?))\b/i, "").replace(/\s+(?:para|pra|a|ao)\s+(?:quem\s+compra|comprador(?:a|es)?|cada\s+pessoa)\s*[.!]?$/i, "")
    .replace(/^\s*(?:na\s+(?:hora\s+da\s+)?compra)?\s*[:,–-]?\s*(?:sobre\s+|se\s+(?=.+)|qual\s+(?:é|e)\s+)?/i, m => (/\bqual\b/i.test(m) ? "Qual é " : ""))
    .replace(/^[\s“"']+|[\s”"'.!]+$/g, "").trim();
  if (!texto) return { tipo: "pergunta", texto: "" };
  const t = texto.charAt(0).toUpperCase() + texto.slice(1);
  return { tipo: "pergunta", texto: (/\?$/.test(t) || !/^(?:qual|quais|como|quant|onde|quando|quem|voc[êe]|tem|precisa|vai|prefere)/i.test(t) ? t : `${t}?`).slice(0, 140) };
}

/** O que a frase pede; `{ aviso }` quando entendeu o assunto mas falta algo; null quando não entendeu. */
export function entenderNoEvento(frase: string, ctx: Contexto): AcaoDoEvento | { aviso: string } | null {
  const original = frase.normalize("NFC").replace(/\s+/g, " ").trim();
  const f = normalizar(original).trim();
  if (!f) return null;
  const forma = lerPedidoDeForma(frase);
  if (forma) {
    if (!ctx.descricao) return { aviso: "O evento ainda não tem descrição para formatar." };
    if (forma.semDestino) return { aviso: `Diga para onde leva: ponha um link em ${forma.alvo ?? "…"} para teatro.com.br` };
    const r = aplicarForma(ctx.descricao, forma);
    return r.vezes && r.texto.length <= 5000 ? { tipo: "descricao", descricao: r.texto } : { aviso: forma.alvo ? `“${forma.alvo}” não aparece na descrição.` : "Diga que palavras da descrição mudam." };
  }

  const resto = (re: RegExp) => { const m = original.match(re); return m ? m[m.length - 1].trim().replace(/^["“'‘]+|["”'’]+$/g, "") : null; };

  // ─── O evento ─────────────────────────────────────────────────────────────
  if (/^(?:pode\s+)?publi(?:que|car|ca)\b|^(?:abr[ae]r?|coloc[ae]r?) (?:a|à) venda\b|^(?:p[oõ]e|coloca) no ar\b/.test(f)) return { tipo: "situacao", situacao: "publicado" };
  if (/^(?:despubli\w*|tir[ae]r? do ar)\b|\b(?:volt[ae]r?|devolv\w*)\b.*\brascunho\b/.test(f)) return { tipo: "situacao", situacao: "rascunho" };
  if (/^cancel[ae]r?\s+(?:o\s+|este\s+|esse\s+)?(?:evento|espetaculo|show)\b/.test(f)) return { tipo: "cancelar-evento" };
  if (/^(?:apag\w*|exclu\w*|delet\w*)\s+(?:o\s+|este\s+|esse\s+)?(?:evento|espetaculo|show)\b/.test(f)) return { tipo: "apagar-evento" };

  const nome = resto(/^(?:renomei[ae](?:\s+(?:o evento|ele))?(?:\s+para)?|o nome (?:[ée]|passa a ser|vai ser)|(?:se\s+)?chama(?:-se)?|mud[ae] o nome para|t[íi]tulo:?)\s+(.+)$/i);
  if (nome) return { tipo: "renomear", titulo: nome.replace(/[.!]+$/, "").slice(0, 200) };

  if (/^sem artista\b/.test(f)) return { tipo: "artista", artista: null };
  const artista = resto(/^(?:o\s+)?(?:artista|companhia|grupo|banda|quem apresenta)\s*(?:[ée]|:)?\s+(.+)$/i);
  if (artista) return { tipo: "artista", artista: artista.replace(/[.!]+$/, "").slice(0, 120) };

  if (/^sem classificacao\b/.test(f)) return { tipo: "classificacao", classificacao: null };
  if (/\bclassifica\w*\b|\b(?:10|12|14|16|18)\s*anos\b|^livre\b|\blivre para todos\b/.test(f)) {
    if (/\blivre\b/.test(f)) return { tipo: "classificacao", classificacao: "livre" };
    const n = f.match(/\b(10|12|14|16|18)\b/);
    return n ? { tipo: "classificacao", classificacao: n[1] } : { aviso: "A classificação é livre, 10, 12, 14, 16 ou 18 anos." };
  }

  if (/^sem descricao\b/.test(f)) return { tipo: "descricao", descricao: null };
  // Os parágrafos de quem cola a sinopse ficam.
  const descricao = /^\s*(?:a\s+)?(?:descri[çc][ãa]o|sinopse|sobre o evento)\s*(?:[ée](?=\s)|:)?\s+([\s\S]+)$/i.exec(frase.normalize("NFC"))?.[1].trim().replace(/^["“'‘]+|["”'’]+$/g, "");
  if (descricao) return { tipo: "descricao", descricao: descricao.slice(0, 5000) };

  if (/^sem (?:imagem|cartaz|foto)\b/.test(f)) return { tipo: "imagem", imagem: null };
  const url = original.match(/https:\/\/\S+/);
  if (url && (/\b(?:imagem|cartaz|foto|capa)\b/.test(f) || original.trim() === url[0])) return { tipo: "imagem", imagem: url[0].replace(/[.,;]+$/, "").slice(0, 500) };
  if (/^(?:imagem|cartaz|foto|capa)\b/.test(f) && /http:\/\//.test(f)) return { aviso: "A imagem tem de começar com https://." };

  // ─── As sessões ───────────────────────────────────────────────────────────
  const portasDita = f.match(PORTAS);
  const fimDito = f.match(FIM);
  const portas = portasDita ? lerHora(portasDita[0]) : null;
  const fim = fimDito ? lerHora(fimDito[0]) : null;
  const conhecidos = ctx.locais.map(l => ({ id: l.id, titulo: l.titulo, cidade: l.cidade ?? null, uf: l.uf ?? null }));
  const semPortasNemFim = f.replace(PORTAS, " ").replace(FIM, " ");
  const x = extrairEvento(semPortasNemFim, conhecidos, ctx.hoje);
  const hora = x.hora;
  const local = x.espaco;

  // "Mude a de sábado para domingo 21h": antes do "para" está a sessão; depois, o que ela passa a ser.
  const muda = /^(?:mud\w*|troc\w*|pass\w*|adi[ae]\w*|antecip\w*|remarc\w*|transf\w*)\b/.test(f);
  const divisa = muda ? semPortasNemFim.search(/\s(?:para|pra)\s/) : -1;
  if (divisa > 0) {
    const antes = semPortasNemFim.slice(0, divisa), depois = semPortasNemFim.slice(divisa);
    const xa = extrairEvento(antes, conhecidos, ctx.hoje);
    const diasAntes = xa.datas.length ? xa.datas : [lerDia(antes, ctx.hoje)].filter((d): d is string => Boolean(d));
    const doFocoAntes = ctx.foco ? ctx.sessoes.find(s => s.id === ctx.foco) ?? null : null;
    const achadas = diasAntes.length ? ctx.sessoes.filter(s => diasAntes.includes(diaDa(s))) : [];
    const sessao = achadas.length === 1 ? achadas[0] : doFocoAntes ?? (ctx.sessoes.filter(s => !s.cancelada).length === 1 ? ctx.sessoes.find(s => !s.cancelada)! : null);
    if (!sessao) return { aviso: "Diga qual sessão: \"mude a de sábado para as 21h\"." };
    const xd = extrairEvento(depois, conhecidos, ctx.hoje);
    const dia = xd.datas[0] ?? lerDia(depois, ctx.hoje);
    if (!dia && !xd.hora && !xd.espaco && !portas && !fim) return null;
    return { tipo: "mudar-sessao", sessao: sessao.id, dia: dia ?? null, hora: xd.hora, local: xd.espaco, portas, fim };
  }

  const ativas = ctx.sessoes.filter(s => !s.cancelada);
  const doFoco = ctx.foco ? ctx.sessoes.find(s => s.id === ctx.foco) ?? null : null;
  // A sessão citada pelo dia ("cancele a de sábado", "mude a de 20/12 para as 21h").
  const pelaData = x.datas.length ? ctx.sessoes.filter(s => x.datas.includes(diaDa(s))) : [];
  const citada = pelaData.length === 1 ? pelaData[0] : null;
  const alvo = doFoco ?? citada ?? (ativas.length === 1 && !/\b(?:nova|mais uma|outra|sessoes)\b/.test(f) ? ativas[0] : null);

  if (/^(?:descancel\w*|reabr[ae]\w*)\b|\bdesfaz\w* o cancelamento\b|^volt[ae] (?:a|com a) sessao\b/.test(f)) {
    const cancelada = doFoco ?? (pelaData.find(s => s.cancelada) ?? null);
    return cancelada ? { tipo: "cancelar-sessao", sessao: cancelada.id, cancelar: false } : { aviso: "Diga qual sessão: \"reabra a de sábado\"." };
  }
  if (/^cancel[ae]r?\b/.test(f)) return alvo ? { tipo: "cancelar-sessao", sessao: alvo.id, cancelar: true } : { aviso: "Diga qual sessão: \"cancele a de sábado\"." };
  if (/^(?:apag\w*|tir[ae]r?|remov\w*|exclu\w*)\b/.test(f)) return alvo ? { tipo: "apagar-sessao", sessao: alvo.id } : { aviso: "Diga qual sessão: \"apague a de sábado\"." };

  const pedeNova = /\b(?:sessao|sessoes|apresentac\w*|mais uma|nova|outra)\b/.test(f) && !doFoco;
  if (!pedeNova && (alvo && (doFoco || muda || portas || fim) )) {
    // Mudar: o dia novo é o que sobra depois de tirar o dia da sessão citada ("mude a de sábado para domingo").
    const novoDia = x.datas.filter(d => !(citada && !doFoco && d === diaDa(citada)))[0] ?? null;
    if (!novoDia && !hora && !local && !portas && !fim) return null;
    return { tipo: "mudar-sessao", sessao: alvo.id, dia: novoDia, hora, local, portas, fim };
  }

  if (pedeNova || (x.datas.length && hora)) {
    if (!x.datas.length) return { aviso: "Diga o dia: \"sessão sábado 20h\"." };
    if (!hora) return { aviso: "Diga a hora: \"às 20h\"." };
    const usados = [...new Set(ctx.sessoes.map(s => s.local_id))].filter(id => ctx.locais.some(l => l.id === id && !l.arquivado));
    const emUso = ctx.locais.filter(l => !l.arquivado);
    const onde = local ?? (usados.length === 1 ? usados[0] : emUso.length === 1 ? emUso[0].id : null);
    if (!onde) return { aviso: x.espacoNovo ? `Não achei "${x.espacoNovo}". Crie o espaço em Espaços.` : "Diga onde: \"no Teatro Guaíra\"." };
    return { tipo: "sessoes-novas", dias: x.datas, hora, local: onde, portas, fim };
  }
  if (acharEvento(f, ctx.locais) && alvo) return { tipo: "mudar-sessao", sessao: alvo.id, dia: null, hora: null, local: acharEvento(f, ctx.locais)!.id, portas: null, fim: null };
  return null;
}
