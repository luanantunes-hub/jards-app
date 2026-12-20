// As perguntas na compra (pedido do dono em 20/12/2026, da comparação com o Hi.Events): o produtor monta até 8 perguntas por evento (tamanho da camiseta,
// restrição alimentar, "como soube do evento?") e quem compra responde no passo dos dados, uma vez por pedido. As respostas ficam no pedido junto com o
// texto da pergunta, para continuarem fazendo sentido se a pergunta mudar depois. Sem banco e sem navegador: só as regras, para as telas, o servidor e os testes.

export type TipoDaPergunta = "texto" | "escolha" | "sim_nao";
export type Pergunta = { id: string; texto: string; tipo: TipoDaPergunta; opcoes: string[]; obrigatoria: boolean };
/** O que fica gravado no pedido: a pergunta como estava na hora da compra e a resposta. */
export type RespostaDoPedido = { id: string; pergunta: string; resposta: string };

export const MAX_PERGUNTAS = 8;
export const MAX_TEXTO_DA_PERGUNTA = 140;
export const MAX_OPCOES = 10;
export const MAX_TEXTO_DA_OPCAO = 60;
export const MAX_RESPOSTA = 300;
export const SIM_NAO = ["Sim", "Não"] as const;

export const TIPOS_DA_PERGUNTA: readonly { tipo: TipoDaPergunta; rotulo: string }[] = [
  { tipo: "texto", rotulo: "Resposta escrita" },
  { tipo: "escolha", rotulo: "Escolher uma opção" },
  { tipo: "sim_nao", rotulo: "Sim ou não" },
];

const ID = /^[a-z0-9]{4,16}$/;
const limpar = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");

/** Um id curto para a pergunta nova (não precisa ser secreto: só distingue as perguntas do mesmo evento). */
export function idDaPergunta(existentes: readonly Pergunta[], sorteio: () => number = Math.random): string {
  for (;;) {
    const id = sorteio().toString(36).slice(2, 10).padEnd(6, "0");
    if (ID.test(id) && !existentes.some(p => p.id === id)) return id;
  }
}

/** Uma pergunta, conferida. Nula se faltar o texto ou se a escolha não tiver pelo menos duas opções diferentes. */
export function lerPergunta(bruto: unknown): Pergunta | null {
  if (!bruto || typeof bruto !== "object") return null;
  const b = bruto as Record<string, unknown>;
  const id = typeof b.id === "string" ? b.id : "";
  const texto = limpar(b.texto, MAX_TEXTO_DA_PERGUNTA);
  const tipo: TipoDaPergunta | null = b.tipo === "texto" || b.tipo === "escolha" || b.tipo === "sim_nao" ? b.tipo : null;
  if (!ID.test(id) || !texto || !tipo) return null;
  let opcoes: string[] = [];
  if (tipo === "escolha") {
    const vistas = new Set<string>();
    for (const o of Array.isArray(b.opcoes) ? b.opcoes : []) {
      const t = limpar(o, MAX_TEXTO_DA_OPCAO);
      if (t && !vistas.has(t.toLowerCase())) { vistas.add(t.toLowerCase()); opcoes.push(t); }
    }
    opcoes = opcoes.slice(0, MAX_OPCOES);
    if (opcoes.length < 2) return null;
  }
  return { id, texto, tipo, opcoes, obrigatoria: b.obrigatoria === true };
}

/** As perguntas do evento (`ticketeria_eventos.perguntas`): só as inteiras, sem id repetido, até 8. */
export function lerPerguntas(bruto: unknown): Pergunta[] {
  if (!Array.isArray(bruto)) return [];
  const saida: Pergunta[] = [];
  for (const b of bruto) {
    const p = lerPergunta(b);
    if (p && !saida.some(x => x.id === p.id)) saida.push(p);
    if (saida.length === MAX_PERGUNTAS) break;
  }
  return saida;
}

/** A folha do produtor: confere a pergunta digitada e diz o que falta, numa frase. */
export function conferirPerguntaDigitada(p: { texto: string; tipo: TipoDaPergunta; opcoes: string[] }): string | null {
  if (!limpar(p.texto, MAX_TEXTO_DA_PERGUNTA)) return "Escreva a pergunta.";
  if (p.texto.trim().length > MAX_TEXTO_DA_PERGUNTA) return `A pergunta pode ter até ${MAX_TEXTO_DA_PERGUNTA} letras.`;
  if (p.tipo === "escolha") {
    const opcoes = [...new Set(p.opcoes.map(o => limpar(o, MAX_TEXTO_DA_OPCAO).toLowerCase()).filter(Boolean))];
    if (opcoes.length < 2) return "Escreva pelo menos duas opções diferentes.";
    if (opcoes.length > MAX_OPCOES) return `Use até ${MAX_OPCOES} opções.`;
  }
  return null;
}

/** As opções que o comprador vê: as da escolha, ou Sim e Não. */
export function opcoesDaPergunta(p: Pergunta): readonly string[] {
  return p.tipo === "sim_nao" ? SIM_NAO : p.tipo === "escolha" ? p.opcoes : [];
}

/** O que o navegador manda: `{ [id da pergunta]: resposta }`. Só textos, até 8, cada um até 300 letras; o resto é ignorado. */
export function lerRespostasBrutas(bruto: unknown): Record<string, string> {
  if (!bruto || typeof bruto !== "object" || Array.isArray(bruto)) return {};
  const saida: Record<string, string> = {};
  for (const [id, v] of Object.entries(bruto as Record<string, unknown>).slice(0, MAX_PERGUNTAS)) {
    if (!ID.test(id)) continue;
    const t = limpar(v, MAX_RESPOSTA);
    if (t) saida[id] = t;
  }
  return saida;
}

/**
 * Confere as respostas contra as perguntas do evento, do jeito que o servidor faz antes de reservar: toda obrigatória respondida, escolha só entre as opções.
 * Devolve o que se grava no pedido (na ordem das perguntas, só as respondidas) ou a frase para o comprador. Resposta a pergunta que não existe é ignorada.
 */
export function conferirRespostas(perguntas: readonly Pergunta[], respostas: Record<string, string>): { ok: true; respostas: RespostaDoPedido[] } | { ok: false; erro: string } {
  const saida: RespostaDoPedido[] = [];
  for (const p of perguntas) {
    const r = (respostas[p.id] ?? "").trim();
    if (!r) {
      if (p.obrigatoria) return { ok: false, erro: `Responda: ${p.texto}` };
      continue;
    }
    const opcoes = opcoesDaPergunta(p);
    if (opcoes.length > 0 && !opcoes.includes(r)) return { ok: false, erro: `Escolha uma das opções em: ${p.texto}` };
    saida.push({ id: p.id, pergunta: p.texto, resposta: r.slice(0, MAX_RESPOSTA) });
  }
  return { ok: true, respostas: saida };
}

/** As respostas gravadas num pedido (`ticketeria_pedidos.respostas`), para as vendas. */
export function lerRespostasDoPedido(bruto: unknown): RespostaDoPedido[] {
  if (!Array.isArray(bruto)) return [];
  return bruto.flatMap(b => {
    const x = (b && typeof b === "object" ? b : {}) as Record<string, unknown>;
    const pergunta = limpar(x.pergunta, MAX_TEXTO_DA_PERGUNTA);
    const resposta = limpar(x.resposta, MAX_RESPOSTA);
    return pergunta && resposta ? [{ id: typeof x.id === "string" ? x.id : "", pergunta, resposta }] : [];
  }).slice(0, MAX_PERGUNTAS);
}
