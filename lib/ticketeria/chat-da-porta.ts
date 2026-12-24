// O chat do Controle de entrada: lê a frase sem IA, para a porta andar rápido. Nome acha o ingresso (dar entrada é o toque da pessoa), código de ingresso confere na
// hora, e o resto (sessão, câmera, links da equipe, relatório) vai direto. Só lógica. Testes: tests/ticketeria-chat-das-telas.test.ts.

import { normalizar } from "@/lib/ticketeria/assistente";
import { acharPorNome, bateComTracos, citadoNaFrase, ehNao, ehSim, fraseComoVeio, lerTracos, limparFrase, temTracos, type ComumDoChat } from "@/lib/ticketeria/chat-de-tela";
import { DA_PORTA } from "@/lib/ticketeria/porta-blocos";

export type SessaoDoChat = { id: string; /** “Hamlet · Sáb, 28/11 às 20:00”. */ rotulo: string };
export type ContextoDaPorta = {
  sessoes: readonly SessaoDoChat[]; sessaoId: string; recentes: readonly { codigo: string; comprador: string }[];
  /** O que está esperando um sim: desfazer uma entrada, ou dar entrada a quem a busca achou sozinho. */ esperando: boolean; /** Os links da equipe estão abertos. */ linksAbertos: boolean; hoje: string;
};
export type EntendidoNaPorta = ComumDoChat | { tipo: "conferir"; codigo: string } | { tipo: "buscar"; nome: string } | { tipo: "desfazer"; /** null = a última entrada. */ nome: string | null; codigo: string | null }
  | { tipo: "quantos" } | { tipo: "sessao"; id: string } | { tipo: "camera" } | { tipo: "criar_link" } | { tipo: "ver_links" } | { tipo: "desligar_link"; /** null = o único ligado. */ nome: string | null } | { tipo: "relatorio" } | { tipo: "ajustar"; pedido: string };

const CODIGO = /^[A-HJ-NP-Z2-9]{10}$/;
/** O código do ingresso escrito no chat: 10 letras e números. Só letras, vale em maiúsculas (“Alexsandra” também tem 10 letras). */
function lerCodigo(bruto: string): string | null {
  const junto = bruto.replace(/[\s-]+/g, "");
  if (CODIGO.test(junto.toUpperCase()) && (/\d/.test(junto) || junto === junto.toUpperCase())) return junto.toUpperCase();
  const gritando = !/\p{Ll}/u.test(bruto);
  return bruto.split(/[^A-Za-z0-9]+/).find(p => CODIGO.test(p.toUpperCase()) && (/\d/.test(p) || (!gritando && p === p.toUpperCase())))?.toUpperCase() ?? null;
}

const ARTIGO = "(?:para\\s+|pra\\s+|pro\\s+|por\\s+|d[aeo]\\s+|[ao]\\s+|ao\\s+)*";
const limparNome = (t: string) => t.replace(/^(?:(?:senhor[a]?|sra?|moc[ao]|menin[ao]|rapaz|dona|seu|cliente|comprador[a]?|ingresso|nome|entrada|d[aeo]|[ao])\s+)+/, "").replace(/\s+(?:por\s+favor|agora|entrar|pelo\s+nome|na\s+lista|que\s+.*|sem\s+.*)$/, "").trim();
const DAR_ENTRADA = new RegExp(`^(?:pode\\s+)?(?:d(?:e|ar|a)\\s+(?:a\\s+)?entrada|liber\\w*(?:\\s+(?:a\\s+)?entrada)?|(?:marqu|marc)\\w*\\s+(?:a\\s+)?(?:entrada|presenca)|entrada|confir\\w*(?:\\s+(?:a\\s+)?entrada)?|confer\\w*|deix\\w*(?:\\s+entrar)?)\\s+${ARTIGO}(.+)$`);
const PROCURAR = new RegExp(`^(?:procur\\w*|busc\\w*|ach[ae]\\w*|encontr\\w*|cade|localiz\\w*|ve(?:r|ja)?\\s+se\\s+tem|tem)\\s+${ARTIGO}(.+)$`);
const CHEGOU = /^(?:[ao]\s+)?(.+?)\s+(?:chegou|esta\s+aqui|ta\s+aqui|esta\s+na\s+porta|perdeu|esqueceu|nao\s+(?:acha|achou|trouxe|encontra)|esta\s+sem|ta\s+sem|ficou\s+sem)\b/;
const GENTE = /\b(?:tod[ao]s?|todo\s+mundo|geral|fila|publico|pessoal|galera)\b/;
// Palavras que nunca são só o nome de alguém: com uma delas, a frase não vira busca.
const NAO_E_NOME = /\b(?:ingressos?|sessa?o\w*|sessoes|link\w*|camera|equipe|port(?:a|as|ao|oes)|relatorio\w*|vend\w*|reembols\w*|evento\w*|quant[ao]s?|qual|quais|como|quando|onde|quem|que|por|para|pra|nao|tem|mud\w+|troc\w+|troqu\w+|abr[aie]\w*|fech\w+|tir\w+|ponh\w+|coloc\w+|mostr\w+|vej\w+|ver|ajud\w+|cri[ae]\w*|apag\w+|deslig\w+|lig(?:ue|ar?)|avis\w+|lembr\w+|cancel\w+|enviar?|envie|mand\w+|hoje|amanha|entr\w+|lista|qr|codigo|cade|oi|ola|bom|boa|obrigad\w+|testar?|teste)\b/;

const REGRA = /^(?:ninguem|nao)\s+(?:pode\s+)?(?:entra|entrar|passa|passar)\s+(?:com|sem|de|depois|antes|apos)\b|^(?:menor(?:es)?|crianca\w*|idos[oa]s?|estudantes?|meia|vips?|cortesias?|quem\s+(?:tem|for|e|vem|vier|comprou))\b.*\b(?:so\s+(?:entr\w*\s+)?com|(?:precisam?|tem|deve\w*)\s+(?:de\s+|que\s+)?(?:mostrar|apresentar|estar|trazer|usar))\b|^so\s+entra\b|^(?:e|esta|sao)\s+proibid/;

export function entenderNaPorta(frase: string, ctx: ContextoDaPorta): EntendidoNaPorta | null {
  const bruto = fraseComoVeio(frase), f = limparFrase(frase), { sessoes, sessaoId, recentes } = ctx;
  if (!f) return null;
  const duvida = (pergunta: string, opcoes: { rotulo: string; frase: string }[] = []): EntendidoNaPorta => ({ tipo: "duvida", pergunta, opcoes });
  if ((ctx.esperando || ctx.linksAbertos) && ehNao(f)) return { tipo: "fechar" };
  if (ctx.esperando && (ehSim(f) || /^(?:pode\s+)?(?:desfa\w*|entrar|d(?:e|ar|a)\s+(?:a\s+)?entrada)$/.test(f))) return { tipo: "sim" };
  const ajuste = /^ajust\w*\s+a\s+porta\s*[:,]?\s+(.+)$/i.exec(bruto);
  if (ajuste) return { tipo: "ajustar", pedido: ajuste[1] };

  const nega = /\bnao\b/.test(f);
  if (/^(?:desfa\w*|desfeit\w*|cancel\w*|anul\w*|volt\w*|estorn\w*)\s+(?:a\s+|as\s+)?(?:ultimas?\s+)?entrad/.test(f) && !nega) {
    const codigo = lerCodigo(bruto), nome = limparNome(f.replace(/^\w+\s+(?:a\s+)?(?:ultima\s+)?entrada\s*/, "").replace(new RegExp(`^${ARTIGO}`), ""));
    if (codigo || nome) return { tipo: "desfazer", nome: codigo ? null : nome, codigo };
    if (/\bultima\b/.test(f)) return recentes.length ? { tipo: "desfazer", nome: null, codigo: recentes[0].codigo } : duvida("Ninguém entrou ainda.");
    return duvida(recentes.length ? "A entrada de quem?" : "Ninguém entrou ainda.", recentes.slice(0, 5).map(r => ({ rotulo: r.comprador, frase: `desfaça a entrada de ${r.codigo}` })));
  }
  const codigo = lerCodigo(bruto);
  if (codigo && !nega) return { tipo: "conferir", codigo };

  // Os links da equipe: criar, ver, copiar, desligar.
  if (/\blinks?\b/.test(f)) {
    if (/\b(?:deslig\w*|revog\w*|apag\w*|cancel\w*|bloque\w*|remov\w*|tir[ae]\w*|exclu\w*)\b/.test(f) && !nega) {
      const nome = f.replace(/^.*?\blinks?\b/, "").replace(/^\s*(?:d[aeo]\s+|chamado\s+)*/, "").replace(/^equipe\b(?:\s+da\s+porta\b)?/, "").trim();
      return { tipo: "desligar_link", nome: nome || null };
    }
    if (/\b(?:cri\w*|nov[oa]|ger\w*|faz\w*|faca|mais\s+um|outro)\b/.test(f) && !nega) return { tipo: "criar_link" };
    return { tipo: "ver_links" };
  }
  if (/\b(?:camera|qr|leitor|escane\w*|scanner)\b/.test(f) && !/\b(?:tir\w*|esconda|nao)\b/.test(f)) return { tipo: "camera" };
  if (/\brelatorio\b|\bbalanco\b|\bquem\s+(?:nao\s+veio|faltou)\b|\bbaix\w*\s+a\s+lista\b/.test(f)) return { tipo: "relatorio" };
  if (/\bquant[ao]s?\b.*\b(?:entr\w*|falt\w*|dentro|chegar\w*|vier\w*|conferid\w*)\b|\bfalta(?:m)?\s+(?:muita\s+gente|quant[ao]s?|entrar)\b|\bcomo\s+(?:esta|ta)\s+a\s+(?:porta|entrada)\b/.test(f)) return { tipo: "quantos" };

  // O que a equipe vê na tela: avisos, lembretes, a lista de antes de abrir.
  if (/\b(?:lembr\w*|avis\w*)\b.*\b(?:equipe|porta|meia|estudante|vip|cortesia|quem\s+(?:le|confere))\b|\b(?:antes\s+de\s+abrir|checklist|lembretes?|ultimas\s+entradas)\b/.test(f) || (DA_PORTA.test(f) && /^(?:mont\w*|ponh\w*|coloc\w*|tir\w*|remov\w*|escrev\w*|inclu\w*|acrescent\w*|adicion\w*|deix\w*|mud\w*)\b/.test(f) && !/\bsess/.test(f))) return { tipo: "ajustar", pedido: bruto };

  // Uma regra dita como fato: “ninguém entra com guarda-chuva”, “menor de 16 só com o responsável”, “estudante precisa mostrar a carteirinha”.
  if (!bruto.includes("?") && REGRA.test(f)) return { tipo: "ajustar", pedido: `lembre a equipe: ${bruto}` };

  const daEntrada = DAR_ENTRADA.exec(f), entrar = /^(?:pode\s+)?(?:deix\w*|liber\w*)\s+(?:[ao]\s+)?(.+?)\s+(?:entrar|passar)$/.exec(f), procura = PROCURAR.exec(f), chegou = CHEGOU.exec(f);
  const titulos = sessoes.map(s => s.rotulo.split(" · ")[0]), titulo = citadoNaFrase(f, titulos), quando = lerTracos(f, ctx.hoje);
  const falaDeSessao = /\bsess(?:ao|oes)\b/.test(f), muda = /^(?:quero\s+)?(?:mud\w*|troc\w*|troqu\w*|abr\w*|ir|va|vai|pass\w*|confer\w*|agora|escolh\w*|sessao|a\s+sessao)\b/.test(f);
  if (!nega && (falaDeSessao || ((titulo || temTracos(quando)) && (muda || !daEntrada && !procura && !chegou)))) {
    const i = sessoes.findIndex(s => s.id === sessaoId);
    if (/\b(?:proxima|seguinte)\b/.test(f)) return sessoes[i + 1] ? { tipo: "sessao", id: sessoes[i + 1].id } : duvida("Esta é a última sessão da lista.");
    if (/\banterior\b/.test(f)) return i > 0 ? { tipo: "sessao", id: sessoes[i - 1].id } : duvida("Esta é a primeira sessão da lista.");
    const achadas = titulo || temTracos(quando) ? sessoes.filter(s => (!titulo || s.rotulo.split(" · ")[0] === titulo) && bateComTracos(quando, lerTracos(s.rotulo))) : [];
    if (achadas.length === 1) return { tipo: "sessao", id: achadas[0].id };
    if (falaDeSessao || muda || achadas.length) return duvida(achadas.length ? "Qual sessão?" : titulo || temTracos(quando) ? "Não achei essa sessão. Era uma destas?" : "Para qual sessão?", (achadas.length ? achadas : sessoes.filter(s => s.id !== sessaoId)).slice(0, 5).map(s => ({ rotulo: s.rotulo, frase: `mude para a sessão ${s.rotulo.replace(" · ", " ")}` })));
  }

  const nome = !nega || chegou ? limparNome(entrar?.[1] ?? daEntrada?.[1] ?? procura?.[1] ?? chegou?.[1] ?? "") : "";
  if (nome && GENTE.test(nome)) return duvida("Cada ingresso é conferido um a um, para ninguém entrar com ingresso repetido.", [{ rotulo: "Ler o QR Code", frase: "abra a câmera" }, { rotulo: "Criar um link para a equipe", frase: "crie um link para a equipe" }]);
  if (nome.length >= 2 && !/^(?:entrada|ingresso|alguem|uma?\s+(?:pessoa|ingresso))s?$/.test(nome) && !(procura && NAO_E_NOME.test(nome))) return { tipo: "buscar", nome };
  if (daEntrada || entrar || (chegou && !nega)) return duvida("Entrada para quem? Escreva o nome de quem comprou ou o código do ingresso.");
  // Só um nome: na porta, é o que mais se escreve.
  const palavras = bruto.split(" ");
  if (palavras.length <= 5 && !/\?\s*$/.test(frase) && /^[\p{L}][\p{L}'’. -]+$/u.test(bruto) && !NAO_E_NOME.test(f) && (palavras.length <= 3 || palavras.every(p => /^\p{Lu}/u.test(p) || /^(?:d[aeo]s?|e)$/.test(normalizar(p))))) return { tipo: "buscar", nome: f };
  return null;
}

/** A entrada recente de quem a frase cita. */
export const entradaDe = <T extends { codigo: string; comprador: string }>(recentes: readonly T[], nome: string): T[] => acharPorNome(recentes, nome, r => [r.comprador]);
