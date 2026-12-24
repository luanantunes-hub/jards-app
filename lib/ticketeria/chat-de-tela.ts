// O que os leitores de frase das telas menores da Ticketeria têm em comum (Recebimentos, Bilheteria, Lista de espera e Controle de entrada): limpar a frase, achar um
// nome no meio dela e a lista do que cada tela sabe fazer. A frase passa primeiro pelo leitor da tela; o que ele não entende vai para a IA (tela-ia.ts), que só pode
// REESCREVER o pedido numa das formas de `COMANDOS`: a forma volta ao mesmo leitor, então a IA nunca faz nada que a pessoa não faria escrevendo. Só lógica.
// Testes: tests/ticketeria-chat-das-telas.test.ts.

import { normalizar } from "@/lib/ticketeria/assistente";

export type OpcaoDoChat = { rotulo: string; frase: string };
/** O que todo leitor pode devolver além dos pedidos da tela. `resposta`: a tela sabe responder, sem IA. */
export type ComumDoChat = { tipo: "sim" } | { tipo: "fechar" } | { tipo: "duvida"; pergunta: string; opcoes: OpcaoDoChat[] };

export const limparFrase = (t: string) => normalizar(t.normalize("NFC")).replace(/[“”"']/g, " ").replace(/\s+/g, " ").trim().replace(/[.!?]+$/, "").trim();
/** A mesma limpeza, com os acentos e as maiúsculas de quem escreveu: as posições batem com as de `limparFrase`. */
export const fraseComoVeio = (t: string) => t.normalize("NFC").replace(/[“”"']/g, " ").replace(/\s+/g, " ").trim().replace(/[.!?]+$/, "").trim();
export const escaparTexto = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const POR_EXTENSO: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, doze: 12, quinze: 15, vinte: 20 };
export const NUMERO = `(?:\\d{1,3}|${Object.keys(POR_EXTENSO).join("|")})`;
export const lerNumero = (t: string) => POR_EXTENSO[t] ?? Number(t);
export const plural = (n: number, um: string, varios: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;
export const juntarNomes = (nomes: readonly string[]) => (nomes.length < 2 ? nomes[0] ?? "" : `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`);

const SIM = /^(?:sim|isso|isso mesmo|ok|okay|certo|confirm(?:o|a|e|ar|ado)|pode(?: ser| ir)?|vai|manda ver)$/;
const NAO = /^(?:nao|cancel\w*|desist\w*|fech\w*|deix\w* (?:pra|para) la|volt(?:e|a|ar)|espera|calma|ainda nao)(?:\s+(?:isso|o cadastro|o aviso|os avisos|o envio|a janela|o formulario))?$/;
export const ehSim = (f: string) => SIM.test(f);
export const ehNao = (f: string) => NAO.test(f);

const palavras = (t: string) => limparFrase(t).split(/[^\p{L}\p{N}@.]+/u).filter(Boolean);
/** Quem a busca pode querer dizer: o nome exato, ou todos os que têm todas as palavras dela (o começo de uma palavra vale a partir de 3 letras). */
export function acharPorNome<T>(itens: readonly T[], busca: string, textos: (i: T) => readonly (string | null)[]): T[] {
  const b = palavras(busca).filter(p => !/^(?:d[aeo]s?|[ao]s?|e)$/.test(p));
  if (!b.length) return [];
  const exatos = itens.filter(i => textos(i).some(t => t && limparFrase(t) === limparFrase(busca)));
  if (exatos.length) return exatos;
  return itens.filter(i => { const tem = textos(i).flatMap(t => (t ? palavras(t) : [])); return b.every(p => tem.some(t => t === p || (p.length >= 3 && t.startsWith(p)))); });
}

/** Um nome da lista citado na frase: o mais comprido, com ou sem o artigo do começo. */
export function citadoNaFrase(f: string, nomes: readonly string[]): string | null {
  for (const nome of [...new Set(nomes)].sort((a, b) => b.length - a.length)) {
    const inteiro = limparFrase(nome);
    for (const n of [inteiro, inteiro.replace(/^(?:o|a|os|as|um|uma)\s+/, "")]) if (n.length >= 3 && new RegExp(`(?<![\\p{L}\\p{N}])${escaparTexto(n)}(?![\\p{L}\\p{N}])`, "u").test(f)) return nome;
  }
  return null;
}

// ─── Achar a sessão pelo que a frase diz ────────────────────────────────────

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"];
export type Tracos = { dia?: number; mes?: number; semana?: number; hora?: number; minuto?: number };
/** O dia e a hora que um texto traz: “dom., 29 nov. · 20h”, “sáb 29/11 às 20:00”, “a sessão de sexta”, “amanhã às 21h30”. `hoje`: "2026-11-28". */
export function lerTracos(texto: string, hoje?: string): Tracos {
  const f = limparFrase(texto), t: Tracos = {};
  const numero = /\b(\d{1,2})\/(\d{1,2})\b/.exec(f), porMes = new RegExp(`\\b(\\d{1,2})\\s*(?:de\\s+)?(${MESES.join("|")})[a-z]*\\b`).exec(f), soDia = /\bdia\s+(\d{1,2})\b/.exec(f);
  if (numero) { t.dia = Number(numero[1]); t.mes = Number(numero[2]); }
  else if (porMes) { t.dia = Number(porMes[1]); t.mes = MESES.indexOf(porMes[2]) + 1; }
  else if (soDia) t.dia = Number(soDia[1]);
  const semana = new RegExp(`\\b(${SEMANA.join("|")})(?:\\.|\\b|inga|ingo|unda|ca|rta|nta|ta|ado)(?:-feira|\\s+feira)?(?![a-z])`).exec(f);
  if (semana) t.semana = SEMANA.indexOf(semana[1]);
  const relativo = /\b(hoje|amanha)\b/.exec(f);
  if (relativo && hoje && !t.dia) { const d = new Date(`${hoje}T12:00:00Z`); if (relativo[1] === "amanha") d.setUTCDate(d.getUTCDate() + 1); t.dia = d.getUTCDate(); t.mes = d.getUTCMonth() + 1; }
  const hora = /\b([01]?\d|2[0-3])(?:h|:)([0-5]\d)?\b/.exec(f) ?? /\bdas\s+([01]?\d|2[0-3])\b(?!\s*(?:primeir|pesso))/.exec(f);
  if (hora) { t.hora = Number(hora[1]); t.minuto = Number(hora[2] ?? 0); }
  return t;
}
/** Tudo o que a frase diz do dia e da hora bate com a sessão; o que a sessão não traz não conta. */
export const bateComTracos = (pedido: Tracos, sessao: Tracos) => (Object.keys(pedido) as (keyof Tracos)[]).every(k => sessao[k] === undefined || sessao[k] === pedido[k]);
export const temTracos = (t: Tracos) => Object.keys(t).length > 0;

// ─── O que cada tela sabe fazer, para a IA ──────────────────────────────────

export type ComandosDaTela = { /** O que é a tela. */ sobre: string; formas: readonly { forma: string; quando: string }[]; /** O que ela não faz, para a IA dizer em vez de inventar. */ naoFaz: string };
/** O que qualquer tela atende (lib/ticketeria/chat-do-app.ts): entram no fim das formas de cada uma, menos nas que têm outro “menu” ou outro “guarde”. */
const DO_MENU: ComandosDaTela["formas"] = [
  { forma: "tire PÁGINA do menu", quando: "não quer mais ver uma página no menu lateral do sistema" },
  { forma: "ponha PÁGINA no menu", quando: "quer um atalho para uma página no menu lateral" },
  { forma: "leve PÁGINA para o topo do menu", quando: "mudar a ordem do menu; ou para o fim, ou antes de PÁGINA, ou depois de PÁGINA" },
  { forma: "chame PÁGINA de NOVO NOME no menu", quando: "dar outro nome a um item do menu" },
];
const DE_QUALQUER_TELA: ComandosDaTela["formas"] = [
  { forma: "crie uma tela para PEDIDO", quando: "quer uma página NOVA só dela, que junte números e listas; PEDIDO é o que ela deve mostrar, com as palavras da frase" },
  { forma: "guarde que FATO", quando: "pede para o sistema se lembrar de um fato sobre a casa; só quando a frase pede para guardar, lembrar ou anotar" },
];
export const formasDe = (tela: string): ComandosDaTela["formas"] => [...COMANDOS[tela].formas, ...(tela === "menu" || tela === "site" || tela === "sala" ? [] : [...DO_MENU, ...DE_QUALQUER_TELA.filter(f => tela !== "porta" || !f.forma.startsWith("guarde"))])];
export const COMANDOS: Record<string, ComandosDaTela> = {
  menu: {
    sobre: "O menu lateral do sistema: a lista de páginas, que cada pessoa arruma do seu jeito.",
    formas: [
      ...DO_MENU,
      { forma: "deixe no menu só PÁGINA, PÁGINA", quando: "quer o menu curto, só com o que citou" },
      { forma: "volte o menu ao original", quando: "desistir de tudo que mudou no menu" },
      { forma: "arrumar o menu", quando: "quer mexer no menu e não diz em quê, ou reclama dele" },
    ],
    naoFaz: "mudar cor, tamanho ou ícone do menu, criar pastas, mudar o menu de outra pessoa, tirar o Início ou o Financeiro",
  },
  minha: {
    sobre: "Uma tela que a própria pessoa criou, com números, listas e gráficos escolhidos por ela.",
    formas: [
      { forma: "chame esta tela de NOVO NOME", quando: "trocar o nome da tela" },
      { forma: "apague esta tela", quando: "não quer mais a tela inteira" },
      { forma: "mostre as versões", quando: "quer ver ou recuperar como a tela já esteve" },
    ],
    naoFaz: "devolver dinheiro, avisar quem espera, mudar preço ou evento (isso fica nas páginas de origem), mostrar a tela para outra pessoa, mandar a tela por e-mail",
  },
  recebimentos: {
    sobre: "Recebimentos: a conta bancária que recebe o valor das vendas de ingressos e o parcelamento no cartão.",
    formas: [
      { forma: "parcele em até N vezes", quando: "mudar em até quantas vezes o comprador divide no cartão, N de 1 a 6; 1 é só à vista" },
      { forma: "cadastrar a conta", quando: "cadastrar pela primeira vez quem recebe o dinheiro" },
      { forma: "trocar a conta", quando: "mudar o banco ou a conta para onde vão os saques" },
      { forma: "cancelar a troca", quando: "desistir de uma troca de conta em andamento" },
      { forma: "digitar o código", quando: "confirmar a troca com o código que chegou por e-mail" },
      { forma: "quando o dinheiro cai", quando: "saber quando o valor das vendas é liberado" },
      { forma: "quanto tenho a receber", quando: "ver quanto vendeu, quanto é da casa, o que está liberado e o que está retido" },
    ],
    naoFaz: "sacar ou transferir dinheiro, mudar taxas, antecipar parcelas, emitir nota fiscal, ter duas contas ao mesmo tempo",
  },
  bilheteria: {
    sobre: "Bilheteria: as pessoas que vendem ingressos na porta do evento, com o acesso de cada uma.",
    formas: [
      { forma: "cadastre NOME, E-MAIL", quando: "dar acesso a alguém novo; com mais de uma pessoa, separe por ponto e vírgula: cadastre NOME, E-MAIL; NOME, E-MAIL. Sem o e-mail na frase, escreva só o nome" },
      { forma: "desligue o acesso de NOME", quando: "a pessoa não pode mais entrar (saiu da equipe, foi demitida, pediu as contas)" },
      { forma: "ligue o acesso de NOME", quando: "a pessoa volta a poder entrar" },
      { forma: "troque o nome de NOME para NOVO NOME", quando: "corrigir o nome de alguém" },
      { forma: "copie o endereço", quando: "o link por onde a equipe entra para vender" },
      { forma: "procure NOME", quando: "achar alguém na lista" },
    ],
    naoFaz: "trocar o e-mail de alguém, apagar uma pessoa, reenviar o convite, mudar a senha de alguém, dar outras permissões, marcar horário de acesso",
  },
  divulgacao: {
    sobre: "Marketing: as ações de divulgação e quanto custaram, o link que conta de onde veio cada venda, o que saiu na imprensa, as conexões que leem o gasto dos anúncios e o modelo que diz o que cada canal vende.",
    formas: [
      { forma: "registre NOME DA AÇÃO no CANAL, de DD/MM a DD/MM, R$ VALOR", quando: "a pessoa divulgou ou gastou com alguma coisa, mesmo contado como um fato; CANAL é Instagram, WhatsApp, e-mail, anúncio, parceiro, Facebook, TikTok ou YouTube; deixe de fora o que ela não disse" },
      { forma: "saiu no VEÍCULO em DD/MM, sobre ASSUNTO", quando: "crítica, matéria ou entrevista na imprensa" },
      { forma: "mude o gasto da ação NOME DA AÇÃO para R$ VALOR", quando: "corrigir quanto custou uma ação já registrada" },
      { forma: "mude o canal da ação NOME DA AÇÃO para CANAL", quando: "corrigir onde foi" },
      { forma: "abra a ação NOME DA AÇÃO", quando: "ver ou corrigir outra coisa numa ação já registrada" },
      { forma: "apague a ação NOME DA AÇÃO", quando: "tirar uma ação já registrada" },
      { forma: "crie um link de EVENTO no CANAL", quando: "um endereço para divulgar que conta as vendas; pode juntar: com o nome NOME" },
      { forma: "importe uma planilha de vendas", quando: "trazer vendas de eventos antigos, de outra ticketeira ou de um arquivo" },
      { forma: "importe uma planilha de gastos", quando: "trazer gastos antigos com divulgação" },
      { forma: "conecte o PLATAFORMA", quando: "ler sozinho o gasto do Meta Ads ou do Google Ads, ou as visitas do Google Analytics" },
      { forma: "leia o PLATAFORMA agora", quando: "atualizar uma conexão" },
      { forma: "desconecte o PLATAFORMA", quando: "parar de ler" },
      { forma: "marque DD/MM como NOME DA DATA", quando: "uma festa, feriado da cidade ou semana que mexe com o movimento da casa" },
      { forma: "simule R$ VALOR por semana", quando: "o que aconteceria gastando outro valor em anúncios" },
      { forma: "planeje EVENTO com R$ VALOR", quando: "montar o calendário de anúncios de um evento" },
      { forma: "mostre a curva da casa", quando: "em que semana antes da sessão as vendas acontecem" },
      { forma: "espero vender N ingressos", quando: "o palpite da pessoa para a próxima sessão" },
    ],
    naoFaz: "criar, publicar, pausar ou mudar anúncios e posts, escrever textos ou artes, mandar mensagem para o público (isso é na tela Público), agendar posts",
  },
  conteudos: {
    sobre: "Conteúdos da casa: cadastros que o site mostra (notícias, elenco, oficinas, temporadas, patrocinadores…). Cada cadastro tem campos (foto, data, papel, biografia) e itens, que ficam em rascunho ou no ar.",
    formas: [
      { forma: "crie um cadastro de NOME com CAMPO, CAMPO e CAMPO", quando: "guardar um tipo de coisa que ainda não tem cadastro; sem campos na frase, escreva só “crie um cadastro de NOME”" },
      { forma: "abra NOME", quando: "ver um cadastro ou um item" },
      { forma: "cadastre TÍTULO", quando: "pôr um item novo; se a frase diz o papel de uma pessoa, escreva “cadastre NOME como PAPEL”; se diz também o evento, “cadastre NOME como PAPEL em EVENTO”" },
      { forma: "mude CAMPO de ITEM para TEXTO", quando: "trocar o que um item diz; sem o texto novo, escreva só “mude CAMPO de ITEM”" },
      { forma: "deixe PALAVRAS em negrito", quando: "destacar um trecho do texto do item aberto; ou “em itálico”; “transforme PALAVRAS em subtítulo”; “ponha um link em PALAVRAS para ENDERECO”" },
      { forma: "publique ITEM", quando: "mostrar no site; “publique tudo” para todos" },
      { forma: "tire ITEM do ar", quando: "esconder do site sem apagar" },
      { forma: "apague ITEM", quando: "não quer mais o item" },
      { forma: "ligue ITEM ao evento EVENTO", quando: "dizer em que evento uma pessoa atua ou de que evento é uma notícia; “ligue todos ao evento EVENTO” para o cadastro inteiro" },
      { forma: "tire ITEM do evento EVENTO", quando: "deixar de aparecer na página do evento, sem apagar" },
      { forma: "mostre só os de EVENTO", quando: "ver quem ou o que está ligado a um evento, também quando a pessoa pergunta: quem está na peça, o que já saiu sobre ela" },
      { forma: "acrescente o campo NOME", quando: "guardar mais uma informação em cada item" },
      { forma: "tire o campo NOME", quando: "não usar mais uma informação" },
      { forma: "chame o campo NOME de NOME", quando: "trocar o nome de uma informação" },
      { forma: "ordene por nome", quando: "a ordem no site; ou “ordene pelos mais recentes”, ou “ordene na minha ordem”" },
      { forma: "mostre em cartões", quando: "o jeito no site; ou “mostre em retratos”, ou “mostre em lista”" },
      { forma: "ponha no menu do site", quando: "o cadastro ganha um lugar no menu do site; ou “tire do menu do site”" },
      { forma: "cole uma lista", quando: "tem vários de uma vez, numa lista, planilha ou texto" },
    ],
    naoFaz: "escrever a notícia ou a biografia sozinha, achar ou gerar fotos, traduzir, agendar a publicação, mandar e-mail, mexer nas páginas do site (isso é na Loja online)",
  },
  integracoes: {
    sobre: "Integrações: o código que mostra os ingressos no site da casa, a chave da loja, os endereços de outros sistemas que o Jards avisa quando algo acontece (ERP, CRM, Zapier, Make) e os pixels de anúncio (Meta, TikTok, Google).",
    formas: [
      { forma: "ligue o pixel do REDE", quando: "saber que anúncio vendeu; REDE é Meta, TikTok ou Google; o código a pessoa cola depois" },
      { forma: "tire o pixel do REDE", quando: "desligar um pixel" },
      { forma: "avise outro sistema quando houver ACONTECIMENTO", quando: "mandar as vendas para um ERP, CRM, planilha, Zapier ou Make; ACONTECIMENTO é venda, reembolso, ingresso lido ou sessão cancelada; pode juntar com “e”; o endereço a pessoa cola depois" },
      { forma: "teste o endereço NOME", quando: "mandar um aviso de teste; sem dizer qual, escreva sem o nome" },
      { forma: "mostre os últimos avisos do endereço NOME", quando: "saber se os avisos estão chegando, o que falhou" },
      { forma: "desligue o endereço NOME", quando: "parar de avisar por um tempo" },
      { forma: "ligue o endereço NOME", quando: "voltar a avisar" },
      { forma: "gere outro segredo do endereço NOME", quando: "a senha que assina os avisos de um endereço vazou ou se perdeu; só quando a pessoa fala de um endereço" },
      { forma: "apague o endereço NOME", quando: "não avisar mais" },
      { forma: "copie o código dos ingressos", quando: "pôr os ingressos à venda dentro do site da casa (WordPress, Wix, Webflow…)" },
      { forma: "desligue a chave da loja", quando: "os sites de fora param de mostrar os ingressos" },
      { forma: "ligue a chave da loja", quando: "voltar a mostrar" },
      { forma: "gere outra chave da loja", quando: "a chave (senha, token, API) vazou ou foi parar onde não devia, sem falar de um endereço" },
    ],
    naoFaz: "instalar o código no site da pessoa, criar anúncios, ler o gasto dos anúncios (isso é em Marketing, em Conexões), integrar com outra ticketeira, emitir nota fiscal, mandar os dados por e-mail",
  },
  site: {
    sobre: "O site da casa, feito de páginas com blocos (destaque, título, texto, colunas, imagem, galeria, vídeo, mapa, botão, contagem, perguntas, patrocinadores, ingressos, agenda, contato), com tema, menu, rodapé, cor e domínio.",
    formas: [
      { forma: "mude o tema para TEMA", quando: "o visual do site inteiro; TEMA é clássico (limpo), editorial (serifa, teatro e música), moderno, noite (escuro, shows) ou calor (quente, festivais)" },
      { forma: "mude o menu para MENU", quando: "MENU é clássico, duas camadas, mínimo ou centralizado" },
      { forma: "mude o rodapé para RODAPE", quando: "RODAPE é simples, colunas ou newsletter" },
      { forma: "abra o rodapé", quando: "escrever contato, endereço, redes sociais ou links no pé do site" },
      { forma: "mude a cor para COR", quando: "a cor do cabeçalho; COR é o nome de uma cor comum" },
      { forma: "mude o título do site para TEXTO", quando: "o nome no alto de todas as páginas" },
      { forma: "ponha o site no ar", quando: "abrir o site ao público" },
      { forma: "tire o site do ar", quando: "fechar o site" },
      { forma: "conecte o domínio DOMINIO", quando: "o endereço do site" },
      { forma: "acrescente BLOCO POSICAO", quando: "algo novo na página; BLOCO é um destes: um destaque, um título, um texto, duas colunas, uma imagem, uma galeria, um vídeo, um mapa, um botão, uma contagem, perguntas, os patrocinadores, os ingressos, a agenda, o contato; POSICAO é no começo, no fim, antes do BLOCO, depois do BLOCO, ou nada" },
      { forma: "ponha as N últimas CONTEUDO POSICAO", quando: "mostrar um conteúdo da casa (notícias, elenco, oficinas); sem número, “ponha CONTEUDO”; os cadastrados estão nos nomes" },
      { forma: "acrescente um texto dizendo: TEXTO", quando: "a pessoa já disse o que o texto diz" },
      { forma: "leve BLOCO POSICAO", quando: "mudar a ordem" },
      { forma: "tire BLOCO", quando: "tirar da página" },
      { forma: "abra BLOCO", quando: "mexer num bloco sem dizer o conteúdo novo" },
      { forma: "mude BLOCO para: TEXTO", quando: "trocar o que um bloco diz pelo texto que a pessoa deu" },
      { forma: "troque PALAVRA por PALAVRA", quando: "corrigir um nome, um preço ou uma data em toda a página" },
      { forma: "deixe PALAVRAS em negrito", quando: "destacar um trecho do texto; ou “em itálico”; ou “tire o negrito de PALAVRAS”; PALAVRAS é o que está escrito na página" },
      { forma: "ponha um link em PALAVRAS para ENDERECO", quando: "um trecho do texto leva a um site, a um e-mail ou a “a página TITULO”; ou “tire o link de PALAVRAS”" },
      { forma: "transforme PALAVRAS em subtítulo", quando: "uma linha do texto vira um subtítulo" },
      { forma: "deixe o texto mais JEITO", quando: "a IA reescreve um texto; JEITO é curto, caloroso ou claro" },
      { forma: "corrija o texto", quando: "erros de português" },
      { forma: "crie a página TITULO", quando: "uma página nova" },
      { forma: "vá para a página TITULO", quando: "abrir outra página" },
      { forma: "apague a página TITULO", quando: "tirar uma página" },
      { forma: "publique a página", quando: "pôr no ar as mudanças da página aberta" },
      { forma: "mostre as versões", quando: "voltar a como a página estava antes" },
    ],
    naoFaz: "criar imagens ou vídeos, comprar domínio, mudar a letra, a cor ou o tamanho de um trecho, pôr código próprio, escrever ou cadastrar notícias e elenco (isso é em Conteúdos), vender produtos, mudar o nome de uma página",
  },
  sala: {
    sobre: "Mapa de lugares: o produtor descreve a sala com as palavras dele e ela aparece desenhada (fileiras de cadeiras, mesas, camarotes e pistas, cada parte num setor).",
    formas: [
      { forma: "SETOR: N fileiras de L com corredor", quando: "cadeiras em fileiras: N fileiras com L lugares em cada uma; no lugar de “com corredor” pode ser “em leque” (curvas), “com dois corredores”, “em arena, palco no meio”, ou nada. Se a frase só diz o total, divida em fileiras iguais de 10 a 30 lugares" },
      { forma: "SETOR: N mesas de L", quando: "mesas com L lugares; pode acrescentar “na frente” ou “nas laterais”" },
      { forma: "SETOR: N camarotes de L", quando: "camarotes, frisas ou lounges com L lugares; pode acrescentar “nas laterais”" },
      { forma: "SETOR: pista para N", quando: "público em pé" },
      { forma: "tire as mesas", quando: "tirar todas as mesas; vale para camarotes, fileiras e pistas" },
      { forma: "limpe a sala", quando: "começar de novo do zero" },
    ],
    naoFaz: "bloquear ou reservar lugares, pôr preço, marcar lugar para cadeira de rodas, mudar o nome de um setor, desenhar banheiros, bar ou saídas",
  },
  espera: {
    sobre: "Lista de espera: quem pediu para ser avisado quando voltarem lugares de um ingresso esgotado.",
    formas: [
      { forma: "avise quem espera EVENTO", quando: "mandar o e-mail de que voltaram lugares; pode juntar o ingresso e o dia: avise quem espera EVENTO INGRESSO DD/MM" },
      { forma: "avise as N primeiras de EVENTO", quando: "o mesmo, só para as N primeiras pessoas da fila" },
      { forma: "avise todas de EVENTO", quando: "o mesmo, para a fila inteira" },
      { forma: "mostre só EVENTO", quando: "ver a fila de um evento" },
      { forma: "procure NOME", quando: "achar uma pessoa na fila" },
      { forma: "mostre todas", quando: "tirar o filtro" },
      { forma: "quantas pessoas esperam", quando: "o tamanho da fila" },
    ],
    naoFaz: "mudar o texto do e-mail, tirar alguém da fila, passar alguém na frente, reservar lugar, marcar dia para avisar, avisar por WhatsApp",
  },
  porta: {
    sobre: "Controle de entrada: a equipe confere os ingressos na porta do evento, pelo celular.",
    formas: [
      { forma: "dê entrada para NOME", quando: "a pessoa chegou sem o ingresso à mão, ou se quer achar o ingresso pelo nome de quem comprou" },
      { forma: "desfaça a entrada de NOME", quando: "a entrada foi marcada por engano" },
      { forma: "quantos entraram", quando: "quantos já entraram ou faltam entrar" },
      { forma: "mude para a sessão EVENTO DD/MM HHh", quando: "conferir outra sessão, como está na lista" },
      { forma: "abra a câmera", quando: "ler o QR Code" },
      { forma: "crie um link para a equipe", quando: "alguém vai ajudar a conferir na porta (um segurança, um amigo) e precisa de acesso, sem login; não vale para quem faltou" },
      { forma: "mostre os links da equipe", quando: "ver ou copiar os links que já existem" },
      { forma: "desligue o link NOME DO LINK", quando: "tirar o acesso de quem está com um link" },
      { forma: "abra o relatório", quando: "o balanço da sessão: por ingresso, por horário, quem não veio" },
      { forma: "ajuste a porta: PEDIDO", quando: "qualquer regra ou recado que a equipe da porta deve lembrar, mesmo dito como um fato (“quem é idoso mostra o documento”, “ninguém entra com garrafa hoje”), e mudar o que ela vê na tela: avisos, lembretes por tipo de ingresso, lista do que conferir antes de abrir, a lista das últimas entradas, a ordem deles. Copie o pedido da pessoa" },
    ],
    naoFaz: "vender ingresso, reembolsar, deixar entrar sem ingresso, trocar o ingresso de sessão, contar quem saiu",
  },
};
/** O que a IA pode devolver: a frase reescrita, a tela montada, ou nada. */
export type RespostaDaTela = { comando?: string; nao_da?: string; montar?: { ordem: string[]; trazer: string; nao_da: string }; fora?: boolean; teto?: boolean; desligada?: boolean; aviso?: string };
/** Os nomes que a IA precisa conhecer (eventos, sessões); nunca de pessoas. */
export const lerNomes = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "").slice(0, 40).map(x => x.trim().slice(0, 120)) : []);
