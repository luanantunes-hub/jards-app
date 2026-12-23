// O chat da Lista de espera: lê a frase sem IA. “Avise as 3 primeiras de Hamlet” abre o aviso preenchido, com o e-mail à vista; só o sim da pessoa manda. Só lógica.
// Testes: tests/ticketeria-chat-das-telas.test.ts.

import { NUMERO, bateComTracos, citadoNaFrase, ehNao, ehSim, lerNumero, lerTracos, limparFrase, temTracos, acharPorNome, plural, type ComumDoChat } from "@/lib/ticketeria/chat-de-tela";
import type { IngressoComEspera, SessaoComEspera } from "@/lib/ticketeria/espera";

export type AlvoDoAviso = { sessao: string; ingresso: string };
export type ContextoDaEspera = { sessoes: readonly SessaoComEspera[]; /** O aviso aberto e quantas pessoas ainda esperam nele. */ aberto: (AlvoDoAviso & { esperando: number }) | null; hoje: string };
export type EntendidoNaEspera = ComumDoChat | ({ tipo: "avisar"; /** null = as que cabem nos lugares livres. */ quantas: number | null } & AlvoDoAviso) | { tipo: "quantas"; n: number }
  | { tipo: "mostrar"; titulo: string } | { tipo: "procurar"; busca: string } | { tipo: "todas" } | { tipo: "contagem" };

export const queEsperam = (i: IngressoComEspera) => i.pessoas.filter(p => p.avisado_em === null);
const TODAS = /\b(?:tod[ao]s?|todo\s+mundo|(?:fila|lista)\s+(?:inteira|toda|completa))\b/;

const SO_VER = /^(?:mostr\w*|ver|veja|quero|filtr\w*|abr\w*|so|somente|apenas|quem|esta|estao|esper\w*|fila|lista|evento|sessao|pessoas?|d[aeo]s?|[oa]s?|para|pra|por|me|em|n[ao]|quantas?)$/;
/** Quantas pessoas a frase pede: um número, “todas”, “a primeira”; null = não diz. Horas e datas não contam. */
function lerQuantas(f: string, total: number): number | null {
  if (TODAS.test(f)) return total;
  if (/\b[ao]\s+primeir[ao](?:\s+(?:pessoa|da\s+fila|da\s+lista))?\b/.test(f)) return 1;
  const m = new RegExp(`\\b(${NUMERO})\\s+(?:primeir[ao]s?|pessoas?|proxim[ao]s?|d[aeo]\\s+fila)\\b|\\b(?:primeir[ao]s?|proxim[ao]s?|so|somente|apenas)\\s+(?:[ao]s?\\s+)?(${NUMERO})\\b(?!\\s*(?:h|:|/|de\\s+(?:jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)))`).exec(f);
  const n = m ? lerNumero(m[1] ?? m[2]) : NaN;
  return n >= 1 ? n : null;
}

export function entenderNaEspera(frase: string, { sessoes, aberto, hoje }: ContextoDaEspera): EntendidoNaEspera | null {
  const f = limparFrase(frase);
  if (!f) return null;
  const titulo = citadoNaFrase(f, sessoes.map(s => s.titulo));
  if (aberto) {
    if (ehNao(f)) return { tipo: "fechar" };
    if (ehSim(f) || /^(?:pode\s+)?(?:envi\w*|mand\w*|avis\w*)(?:\s+(?:agora|os\s+avisos|o\s+aviso|o\s+e-?mail|os\s+e-?mails|el[ae]s))?$/.test(f)) return { tipo: "sim" };
    const n = new RegExp(`^(?:so\\s+)?(?:para\\s+)?(?:[ao]s?\\s+)?(${NUMERO})$`).exec(f), q = n ? lerNumero(n[1]) : titulo ? null : lerQuantas(f, aberto.esperando);
    if (q !== null && !temTracos(lerTracos(f, hoje))) return { tipo: "quantas", n: Math.max(1, Math.min(q, aberto.esperando)) };
  }
  if (/\bwhats\w*|\bzap\b/.test(f)) return { tipo: "duvida", pergunta: "O aviso da lista de espera sai por e-mail.", opcoes: titulo ? [{ rotulo: "Avisar por e-mail", frase: `avise quem espera ${titulo}` }] : [] };

  const pedeAviso = /\b(?:avis[ae]\w*|mand[ae]\w*|envi[ae]\w*|cham[ae]\w*|notifi\w*|convid\w*)\b/.test(f) && !/\bnao\s+(?:avis|mand|envi|cham)\w*|\b(?:quem|quantas?)\s+(?:ja\s+)?(?:foi|foram|avisei)\b|\bmude\b|\btexto\b/.test(f);
  if (pedeAviso) {
    const pedido = lerTracos(f, hoje);
    const todos = sessoes.flatMap(s => s.ingressos.map(i => ({ s, i, esperam: queEsperam(i).length })));
    if (!todos.some(x => x.esperam > 0)) return { tipo: "duvida", pergunta: todos.length ? "Todos da lista já foram avisados." : "Ninguém está na lista de espera agora.", opcoes: [] };
    const daSessao = todos.filter(x => (!titulo || x.s.titulo === titulo) && bateComTracos(pedido, lerTracos(x.s.quando)));
    // O nome do ingresso vale fora do título: “Camarote” pode ser também uma palavra do evento.
    const resto = titulo ? f.replace(limparFrase(titulo), " ") : f, ingresso = citadoNaFrase(resto, daSessao.map(x => x.i.nome));
    const alvo = daSessao.filter(x => x.esperam > 0 && (!ingresso || x.i.nome === ingresso));
    const nome = (x: (typeof todos)[number]) => `${x.s.titulo}, ${x.i.nome}`;
    const dizer = (x: (typeof todos)[number]) => `avise ${quantas ? `as ${quantas} primeiras` : "quem espera"} ${x.s.titulo} ${x.i.nome} ${paraFrase(x.s.quando)}`.trim();
    const quantas = lerQuantas(titulo ? resto : f, alvo.length === 1 ? alvo[0].esperam : Number.MAX_SAFE_INTEGER);
    const comLugar = alvo.filter(x => x.i.livres > 0);
    if (comLugar.length === 1) return { tipo: "avisar", sessao: comLugar[0].s.id, ingresso: comLugar[0].i.id, quantas: quantas === null ? null : Math.min(quantas, comLugar[0].esperam) };
    if (comLugar.length > 1) return { tipo: "duvida", pergunta: "Quem avisar? Cada aviso é de um ingresso de uma sessão.", opcoes: comLugar.slice(0, 5).map(x => ({ rotulo: `${nome(x)}, ${x.s.quando.split(" · ").slice(0, 2).join(" ")} (${plural(x.i.livres, "lugar livre", "lugares livres")})`, frase: quantas === Number.MAX_SAFE_INTEGER ? `avise todas de ${x.s.titulo} ${x.i.nome} ${paraFrase(x.s.quando)}` : dizer(x) })) };
    if (alvo.length) return { tipo: "duvida", pergunta: `Ainda não voltou lugar de ${alvo.length === 1 ? nome(alvo[0]) : titulo ?? "nenhum ingresso da lista"}. O aviso sai quando houver lugar.`, opcoes: [] };
    const agora = todos.filter(x => x.s.titulo === titulo && x.esperam > 0 && x.i.livres > 0);
    if (titulo && temTracos(pedido) && agora.length) return { tipo: "duvida", pergunta: `${titulo} não tem sessão com fila nesse dia, e o aviso sai na hora, sem dia marcado. Avisar agora?`, opcoes: agora.slice(0, 4).map(x => ({ rotulo: `${x.i.nome}, ${x.s.quando.split(" · ").slice(0, 2).join(" ")}`, frase: dizer(x) })) };
    const outras = todos.filter(x => x.esperam > 0 && x.i.livres > 0);
    return { tipo: "duvida", pergunta: "Não achei gente esperando nessa sessão.", opcoes: outras.slice(0, 4).map(x => ({ rotulo: nome(x), frase: `avise quem espera ${x.s.titulo} ${x.i.nome} ${paraFrase(x.s.quando)}` })) };
  }
  if (/^(?:mostr\w*|ver|veja|volt\w*\s+(?:para|a))\s+(?:tod[ao]s|(?:a\s+)?(?:fila|lista)\s+(?:toda|inteira|completa)|todas?\s+as\s+(?:filas|sessoes|listas))$|^(?:tod[ao]s|limp\w*(?:\s+o\s+filtro)?)$/.test(f)) return { tipo: "todas" };
  if (/\bquant[ao]s?\b.*\b(?:pessoas?|gente|esper\w*|fila|lista)\b|\btamanho\s+da\s+(?:fila|lista)\b/.test(f)) return titulo ? { tipo: "mostrar", titulo } : { tipo: "contagem" };
  // Só o evento, sem outro pedido na frase: a fila dele. Com mais alguma coisa, quem lê é a IA.
  if (titulo && !(f.replace(limparFrase(titulo), " ").replace(/^(?:o|a|os|as)\s+/, "").split(/\s+/).some(p => p && !SO_VER.test(p)))) return { tipo: "mostrar", titulo };
  const busca = /^(?:procur\w*|busc\w*|ach\w*|encontr\w*|cade|mostr\w*|ver)\s+(?:[ao]\s+|por\s+)?(.+)$/.exec(f), pessoas = sessoes.flatMap(s => s.ingressos.flatMap(i => i.pessoas));
  if (busca && (/^(?:procur|busc|ach|encontr|cade)/.test(f) || acharPorNome(pessoas, busca[1], p => [p.nome, p.email]).length)) return { tipo: "procurar", busca: busca[1] };
  if (!busca && acharPorNome(pessoas, f, p => [p.nome, p.email]).length) return { tipo: "procurar", busca: f };
  return null;
}

/** “dom., 29 nov. · 20h · Teatro” como a pessoa escreveria no chat, sem a sala. */
const paraFrase = (quando: string) => { const t = lerTracos(quando), dois = (n: number) => String(n).padStart(2, "0"); return [t.dia && t.mes ? `${dois(t.dia)}/${dois(t.mes)}` : "", t.hora !== undefined ? `${t.hora}h${t.minuto ? dois(t.minuto) : ""}` : ""].filter(Boolean).join(" "); };
