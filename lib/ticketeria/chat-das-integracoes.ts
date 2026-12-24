// O chat de Integrações: lê a frase sem IA. Um código de pixel colado diz sozinho de que rede é; um endereço https vira um aviso novo; o resto (testar, ligar, desligar,
// trocar o que cada endereço recebe, a chave da loja) vai direto. Endereço e código nunca vão para a IA: um endereço de aviso costuma trazer uma senha dentro
// (`temEndereco`). Apagar e trocar a chave só perguntam: quem confirma é a pessoa. Só lógica. Testes: tests/ticketeria-chat-das-telas.test.ts.

import { ehNao, ehSim, limparFrase, type ComumDoChat } from "@/lib/ticketeria/chat-de-tela";
import { reconhecerPixels, temPixels, type Pixels, type RedeDoPixel } from "@/lib/ticketeria/pixels";
import { EVENTOS_DO_WEBHOOK, type EventoDoWebhook } from "@/lib/ticketeria/webhooks-eventos";
import { nomeDoEndereco, type WebhookDaLista } from "@/lib/ticketeria/webhooks-tela";

export type ContextoDasIntegracoes = { webhooks: readonly WebhookDaLista[]; pixels: Pixels; /** O endereço que está aberto na tela. */ aberto: string | null; /** Há uma pergunta de sim ou não na tela. */ esperando: boolean };
export type EntendidoNasIntegracoes = ComumDoChat | { tipo: "pixels"; pixels: Pixels } | { tipo: "pedir_pixel"; rede: RedeDoPixel | null } | { tipo: "tirar_pixel"; rede: RedeDoPixel }
  | { tipo: "novo_aviso"; url: string | null; eventos: EventoDoWebhook[] } | { tipo: "eventos"; id: string; eventos: EventoDoWebhook[] }
  | { tipo: "testar" | "ver_avisos" | "girar_segredo" | "apagar_aviso"; id: string } | { tipo: "ligar_aviso"; id: string; ligar: boolean }
  | { tipo: "ligar_chave"; ligar: boolean } | { tipo: "girar_chave" } | { tipo: "copiar_codigo" };

const URL_NA_FRASE = /https?:\/\/[^\s"'<>]+/i;
/** Endereço, código ou trecho de script: só a tela lê. */
export const temEndereco = (frase: string) => URL_NA_FRASE.test(frase) || /[a-z0-9-]+\.[a-z]{2,}\/\S{8,}|<script|fbq\(|ttq\.|\bwhsec|\b[A-Za-z0-9_-]{24,}\b/i.test(frase) || temPixels(reconhecerPixels(frase));

const DO_EVENTO: Record<EventoDoWebhook, RegExp> = {
  "pedido.pago": /\b(?:vend\w*|compr\w*|pedidos?\s+pag\w*|pag\w*|ingressos?\s+vendid\w*)\b/, "pedido.reembolsado": /\b(?:reembols\w*|estorn\w*|devolu\w*|cancelar\w*\s+(?:a\s+)?compra)\b/,
  "ingresso.lido": /\b(?:lid[oa]s?|entr(?:ar|ou|adas?|arem)|porta|check-?in|chegar\w*|presenca)\b/, "sessao.cancelada": /\bsess(?:ao|oes)\b.*\bcancel\w*|\bcancel\w*\b.*\bsess(?:ao|oes)\b|\bcancelamentos?\b/,
};
export function lerAcontecimentos(f: string): EventoDoWebhook[] {
  if (/\b(?:tudo|todos\s+os\s+(?:avisos|acontecimentos|eventos)|qualquer\s+coisa)\b/.test(f)) return [...EVENTOS_DO_WEBHOOK];
  const semCancelada = f.replace(/\bcancel\w*\s+(?:uma?\s+|a\s+)?sess(?:ao|oes)\b|\bsess(?:ao|oes)\s+(?:for(?:em)?\s+)?cancel\w*/g, " ");
  return EVENTOS_DO_WEBHOOK.filter(e => DO_EVENTO[e].test(e === "sessao.cancelada" ? f : semCancelada));
}
const lerRede = (f: string): RedeDoPixel | null => (/\btik\s?tok\b/.test(f) ? "tiktok" : /\b(?:meta|facebook|face|instagram|insta|fb)\b/.test(f) ? "meta" : /\b(?:google|analytics|ga4?|tag\s+manager|gtm|adwords)\b/.test(f) ? "google" : null);

const DESLIGA = /\b(?:deslig\w*|desativ\w*|paus\w*|suspend\w*|par(?:e|ar|a)\s+de\s+(?:avisar|mandar|enviar|mostrar))\b/, LIGA = /\b(?:lig(?:ue|a|ar)|relig\w*|ativ(?:e|a|ar)|reativ\w*|volt\w*\s+a\s+(?:avisar|mandar|mostrar))\b/;
const TIRA = /\b(?:tir[ae]\w*|remov\w*|apag\w*|exclu\w*|delet\w*)\b/, OUTRO = /\b(?:ger[ae]\w*|cri[ae]\w*|troc\w*|troqu\w*|mud\w*|renov\w*|nov[ao])\b/;
const ENDERECO = /\b(?:enderecos?|webhooks?|sistemas?|avisos?|zapier|make|erp|crm|integromat|n8n|pluga)\b/;

export function entenderNasIntegracoes(frase: string, ctx: ContextoDasIntegracoes): EntendidoNasIntegracoes | null {
  const f = limparFrase(frase), { webhooks } = ctx;
  if (!f) return null;
  if (ctx.esperando && ehSim(f)) return { tipo: "sim" };
  if ((ctx.esperando || ctx.aberto) && ehNao(f)) return { tipo: "fechar" };
  const duvida = (pergunta: string, opcoes: { rotulo: string; frase: string }[] = []): EntendidoNasIntegracoes => ({ tipo: "duvida", pergunta, opcoes });
  const nega = /\bnao\b/.test(f), url = URL_NA_FRASE.exec(frase)?.[0].replace(/[),.;!?]+$/, "") ?? null;

  if (url && !/fbq\(|ttq\.|<script/.test(frase)) {
    const fora = limparFrase(frase.replace(url, " ")), igual = webhooks.find(w => w.url === url), eventos = lerAcontecimentos(fora);
    if (!/^https:/i.test(url)) return duvida("O endereço precisa começar com https://, para os dados de quem comprou irem protegidos.");
    if (igual) return eventos.length ? { tipo: "eventos", id: igual.id, eventos } : { tipo: "ver_avisos", id: igual.id };
    return { tipo: "novo_aviso", url, eventos: eventos.length ? eventos : ["pedido.pago"] };
  }
  const rede = lerRede(f), falaDePixel = /\bpixel?s?\b|\bpixels\b|\brastrea\w*|\btag\b/.test(f);
  if ((falaDePixel || rede) && (TIRA.test(f) || DESLIGA.test(f)) && !nega) {
    const ligadas = (["meta", "tiktok", "google"] as const).filter(r => ctx.pixels[r]), alvo = rede ?? (ligadas.length === 1 ? ligadas[0] : null), NOME = { meta: "Meta", tiktok: "TikTok", google: "Google" };
    if (alvo) return ctx.pixels[alvo] ? { tipo: "tirar_pixel", rede: alvo } : duvida(`O pixel do ${NOME[alvo]} não está ligado.`);
    return duvida(ligadas.length ? "Qual pixel?" : "Nenhum pixel está ligado.", ligadas.map(r => ({ rotulo: NOME[r], frase: `tire o pixel do ${NOME[r]}` })));
  }
  const codigos = reconhecerPixels(frase);
  if (temPixels(codigos)) return { tipo: "pixels", pixels: codigos };
  if (falaDePixel && !nega && !/\?\s*$/.test(frase)) return { tipo: "pedir_pixel", rede };

  // A chave da loja e o código para o site.
  if (/\bchave\b/.test(f) && !/\b(?:pix|segredo)\b/.test(f) && !nega) {
    if (DESLIGA.test(f)) return { tipo: "ligar_chave", ligar: false };
    if (OUTRO.test(f) || /\boutra\b/.test(f)) return { tipo: "girar_chave" };
    if (LIGA.test(f)) return { tipo: "ligar_chave", ligar: true };
  }
  if (/\b(?:copi\w*|peg\w*|quero|cad[eê]|mostr\w*|ver)\b.*\bcodigo\b|^(?:o\s+)?codigo(?:\s+(?:dos\s+ingressos|do\s+site|para\s+o\s+site))?$|\b(?:ingressos?|vend\w*)\b.*\bn[oa]\s+(?:meu\s+|nosso\s+)?(?:site|wordpress|wix|webflow|squarespace|blog)\b/.test(f) && !nega && !/\?\s*$/.test(frase)) return { tipo: "copiar_codigo" };

  // Um endereço já cadastrado: o citado, o aberto ou o único.
  const palavras = new Set(f.split(/[^\p{L}\p{N}.-]+/u)), citados = webhooks.filter(w => { const n = limparFrase(nomeDoEndereco(w.url)); return f.includes(n) || n.split(/[.\s-]+/).some(p => p.length >= 3 && !/^(?:hooks?|webhooks?|https|exemplo|com|net|org|www|api|app)$/.test(p) && palavras.has(p)); });
  const aviso = (fazer: (id: string) => EntendidoNasIntegracoes, verbo: string): EntendidoNasIntegracoes => {
    if (citados.length === 1) return fazer(citados[0].id);
    if (!citados.length && ctx.aberto && webhooks.some(w => w.id === ctx.aberto)) return fazer(ctx.aberto);
    if (!citados.length && webhooks.length === 1) return fazer(webhooks[0].id);
    const lista = citados.length ? citados : webhooks;
    return duvida(webhooks.length ? "Qual endereço?" : "Nenhum endereço cadastrado ainda. Cole aqui o endereço que o outro sistema entrega, começando com https://.", lista.slice(0, 5).map(w => ({ rotulo: nomeDoEndereco(w.url), frase: `${verbo} ${nomeDoEndereco(w.url)}` })));
  };
  const deEndereco = ENDERECO.test(f) || citados.length > 0;
  if (nega) return null;
  if (/\btest\w*\b/.test(f)) return aviso(id => ({ tipo: "testar", id }), "teste o endereço");
  if (/\bsegredo\b/.test(f) && (OUTRO.test(f) || /\boutro\b/.test(f))) return aviso(id => ({ tipo: "girar_segredo", id }), "gere outro segredo do endereço");
  if (/\bultimos?\s+avisos?\b|\b(?:avisos?|webhooks?)\b.*\b(?:chegand\w*|falh\w*|chegou|chegaram|foram|saiu|sairam)\b|\bhistorico\b/.test(f)) return aviso(id => ({ tipo: "ver_avisos", id }), "mostre os últimos avisos do endereço");
  if (deEndereco && TIRA.test(f)) return aviso(id => ({ tipo: "apagar_aviso", id }), "apague o endereço");
  if (deEndereco && DESLIGA.test(f)) return aviso(id => ({ tipo: "ligar_aviso", id, ligar: false }), "desligue o endereço");
  if (deEndereco && LIGA.test(f)) return aviso(id => ({ tipo: "ligar_aviso", id, ligar: true }), "ligue o endereço");
  const eventos = lerAcontecimentos(f), manda = /^(?:quero\s+(?:que\s+)?)?(?:me\s+)?(?:avis\w*|mand\w*|envi\w*|receb\w*|conect\w*|integr\w*|cadastr\w*|cri[ae]\w*|nov[oa]|adicion\w*|acrescent\w*)\b/.test(f);
  if (citados.length === 1 && eventos.length && !/\bnov[oa]\b/.test(f) && /\b(?:receb\w*|avis\w*|mand\w*|so|tambem)\b/.test(f)) {
    const antes = citados[0].eventos, tambem = /\btambem\b/.test(f);
    return { tipo: "eventos", id: citados[0].id, eventos: tambem ? EVENTOS_DO_WEBHOOK.filter(e => antes.includes(e) || eventos.includes(e)) : eventos };
  }
  if (manda && (deEndereco || (eventos.length && /\b(?:quando|cada|sistema|para\s+o|pro)\b/.test(f))) && !/\?\s*$/.test(frase)) return { tipo: "novo_aviso", url: null, eventos: eventos.length ? eventos : ["pedido.pago"] };
  return null;
}
