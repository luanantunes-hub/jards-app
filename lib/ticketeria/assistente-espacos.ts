// O assistente pequeno na tela de Espaços (pedido do dono, 18/12/2026): o mesmo jeito do da Programação (lib/ticketeria/assistente.ts).
// A lista de espaços é a resposta: o pedido foca um espaço, mostra os arquivados ou muda um dado (criar espaço, renomear, criar
// setor), e a linha que mudou fica marcada, com "Desfazer". Este arquivo é só lógica: entender a frase sem custo e validar o que
// vem da IA. Rota: app/api/ticketeria/lojas/[id]/assistente-espacos. Testes: tests/ticketeria-assistente.test.ts.

import { acharEvento, lerPedidoDeColunas, limparTitulo, normalizar, validarColunas, type PedidoDeColunas } from "@/lib/ticketeria/assistente";

export type EspacoDoAssistente = { id: string; titulo: string; arquivado: boolean; salas: { id: string; titulo: string }[] };

/** As colunas da lista de espaços, ao lado do nome (pedidas pelo chat, como na de eventos). */
export type ColunaDoEspaco = "cidade" | "lugares" | "salas" | "setores" | "sessoes" | "fuso";
export const COLUNAS_DO_ESPACO: readonly ColunaDoEspaco[] = ["cidade", "lugares", "salas", "setores", "sessoes", "fuso"];
// Sem "salas" por padrão: quase todo espaço tem uma sala só, e a palavra confundia com setor (Luan, 18/12/2026). Pede-se "mostra as salas".
export const COLUNAS_DO_ESPACO_PADRAO: readonly ColunaDoEspaco[] = ["cidade", "setores", "lugares"];
const PALAVRAS_DA_COLUNA_DO_ESPACO: readonly [ColunaDoEspaco, RegExp][] = [
  ["sessoes", /\b(?:quantas sess\w*|numero de sess\w*|sess(?:ao|oes)(?: por vir)?)\b/],
  ["setores", /\bsetor(?:es)?\b/],
  ["salas", /\bsalas?\b/],
  ["lugares", /\b(?:lugares|capacidade|lotacao|assentos)\b/],
  ["fuso", /\b(?:fuso|fuso horario)\b/],
  ["cidade", /\b(?:cidades?|onde|uf|estados?)\b/],
];

/** As colunas da lista de espaços que a frase pede ("mostra os setores", "tira a cidade"). Número ou "arquivados" é outro pedido. */
export const lerColunasDoEspaco = (f: string, citaEspaco: boolean) =>
  lerPedidoDeColunas(f, PALAVRAS_DA_COLUNA_DO_ESPACO, { citaItem: citaEspaco, pedeOutraCoisa: /\d|\barquivad/.test(f) });

export type IntencaoDeEspaco =
  | { acao: "informar"; espaco: string }
  | { acao: "colunas"; colunas: PedidoDeColunas<ColunaDoEspaco> }
  | { acao: "arquivados" }
  | { acao: "criar"; nome: string; cidade: string | null; uf: string | null }
  | { acao: "renomear"; espaco: string; nome: string }
  | { acao: "setor"; espaco: string; sala: string | null; nome: string; lugares: number }
  // Sem janelas ("tudo vira chat", 18/12/2026): o que a folha do espaço e a da sala faziam, o chat faz.
  | { acao: "editar"; espaco: string; cidade: string | null; uf: string | null; endereco: string | null; fuso: string | null }
  | { acao: "arquivar"; espaco: string; arquivar: boolean }
  | { acao: "sala"; espaco: string; nome: string };

/** Os fusos que a frase pode citar ("fuso do Acre", "horário de Manaus"). */
const FUSOS: readonly [string, RegExp][] = [
  ["America/Manaus", /\b(?:manaus|amazonas|mato grosso|cuiaba|rondonia|porto velho|roraima|boa vista)\b/],
  ["America/Rio_Branco", /\b(?:acre|rio branco)\b/],
  ["America/Noronha", /\bnoronha\b/],
  ["America/Sao_Paulo", /\b(?:brasilia|sao paulo)\b/],
];
const FUSOS_VALIDOS = new Set(FUSOS.map(([id]) => id));

/** "Curitiba/PR", "Curitiba, PR", "Curitiba - PR" ou só "Curitiba". */
function cidadeEUf(bruto: string): { cidade: string | null; uf: string | null } {
  const m = bruto.trim().match(/^(.+?)(?:\s*[,/-]\s*|\s+)([A-Za-z]{2})\.?$/);
  if (m && UFS.has(m[2].toUpperCase())) return { cidade: limparTitulo(m[1]).slice(0, 120) || null, uf: m[2].toUpperCase() };
  const so = bruto.trim();
  if (UFS.has(so.toUpperCase()) && so.length === 2) return { cidade: null, uf: so.toUpperCase() };
  return { cidade: limparTitulo(so).slice(0, 120) || null, uf: null };
}

const UFS = new Set("AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" "));
const MAX_LUGARES = 200_000;

/** "1.200" ou "1200" vira 1200; fora de 1 a 200.000, null. */
const lerLugares = (bruto: string) => { const n = Number(bruto.replace(/\./g, "")); return Number.isInteger(n) && n >= 1 && n <= MAX_LUGARES ? n : null; };

/**
 * O atalho local dos espaços. Null quando não entende (aí vai à IA). `foco`: o espaço em que o chat está (o lápis da lista, ou o
 * último citado): sem outro espaço na frase, o pedido é dele ("renomeie para Guaíra", "arquive", "fica em Curitiba/PR").
 */
export function acharIntencaoDeEspaco(frase: string, espacos: readonly EspacoDoAssistente[], foco: string | null = null): IntencaoDeEspaco | null {
  const original = frase.normalize("NFC").trim();
  const f = normalizar(original);
  if (!f) return null;
  const doFoco = foco ? espacos.find(e => e.id === foco) ?? null : null;
  const citado = (trecho: string) => acharEvento(trecho, espacos) ?? doFoco;

  const renomear = f.match(/\b(?:renomear|renomeia|renomeie|(?:troca|trocar|troque|muda|mudar|mude) o nome)\b(.*?)\bpara\b/);
  if (renomear) {
    const espaco = renomear[1].trim() ? acharEvento(renomear[1], espacos) : doFoco;
    const nome = limparTitulo(original.slice((renomear.index ?? 0) + renomear[0].length));
    return espaco && nome ? { acao: "renomear", espaco: espaco.id, nome } : null;
  }

  // Setor: "setor Plateia com 300 lugares no Teatro X", "Pista de 500 lugares no Galpão".
  const lugares = f.match(/\b(\d{1,3}(?:\.\d{3})+|\d{1,6})\s*lugares\b/);
  if (/\bsetor\b/.test(f) || lugares) {
    const espaco = citado(f);
    const n = lugares ? lerLugares(lugares[1]) : null;
    if (!espaco || !n) return null;
    const sala = espaco.salas.length > 1 ? acharEvento(f, espaco.salas) : null;
    const antes = original.slice(0, lugares!.index);
    const nomeBruto = antes.replace(/^.*?\b(?:setor|criar|crie|adicionar|adicione|novo|nova)\b/i, "").replace(/\b(?:com|de)\s*$/i, "");
    const nome = limparTitulo(nomeBruto.replace(/^\s*(?:setor|o|a|um|uma)\s+/i, ""));
    return nome ? { acao: "setor", espaco: espaco.id, sala: sala?.id ?? null, nome: nome.slice(0, 120), lugares: n } : null;
  }

  const criar = f.match(/^(?:quero )?(?:criar?|crie|cadastrar?|cadastre|adicionar?|adicione|novo|nova)\b(?:\s+(?:o|um|uma))?(?:\s+novo)?\s+(?:espaco|local|teatro|sala de espetaculos|casa)\b(?:\s+(?:chamad[oa]|com o nome|de nome))?[\s:]*/);
  if (criar) {
    let resto = original.slice(criar[0].length);
    // "Teatro X em Curitiba, PR": a cidade e o estado no fim são opcionais.
    let cidade: string | null = null, uf: string | null = null;
    const onde = resto.match(/\s+em\s+([^,]+?)(?:\s*[,/-]\s*|\s+)([A-Za-z]{2})\s*$/) ?? resto.match(/\s+em\s+([^,]+?)\s*$/);
    if (onde) {
      const sigla = onde[2]?.toUpperCase();
      if (!onde[2] || UFS.has(sigla!)) { cidade = limparTitulo(onde[1]).slice(0, 120) || null; uf = onde[2] ? sigla! : null; resto = resto.slice(0, onde.index); }
    }
    const nome = limparTitulo(resto);
    // Termo genérico ("criar teatro") vira o próprio nome: "Teatro …".
    const generico = f.match(/\b(teatro|casa)\b/)?.[1];
    const nomeFinal = nome && generico && !normalizar(nome).startsWith(generico) && /\b(?:teatro|casa)\b/.test(normalizar(original.slice(0, criar[0].length))) ? `${generico[0].toUpperCase()}${generico.slice(1)} ${nome}` : nome;
    return nomeFinal ? { acao: "criar", nome: nomeFinal.slice(0, 200), cidade, uf } : null;
  }

  // Arquivar e tirar do arquivo ("arquive o Teatro X", "desarquive", "volta a usar o Galpão").
  if (/^(?:arquiv[ae]r?|guard[ae]r?)\b/.test(f) || /\b(?:desarquiv\w*|tir[ae]r? do arquivo|reativ\w*|volt[ae]r? a usar)\b/.test(f)) {
    const espaco = citado(f);
    return espaco ? { acao: "arquivar", espaco: espaco.id, arquivar: /^(?:arquiv|guard)/.test(f) } : null;
  }

  // Sala nova: "sala Térreo no Teatro X", "crie a sala 2", "nova sala Mezanino", "esse espaço tem outra sala, o Guairinha".
  const sala = f.match(/^(?:(?:ess[ea]|o|a)\s+(?:espaco|local|teatro|casa)\s+)?(?:(?:tem|temos|ha|existe)\s+)?(?:(?:quero\s+)?(?:cri[ae]r?|adicion[ae]r?|nova|mais uma|outra)\s+)?(?:(?:a|uma)\s+)?(?:nova\s+|outra\s+)?sala\b[\s,:]*/);
  if (sala) {
    let resto = original.slice(sala[0].length);
    const espaco = acharEvento(f, espacos);
    if (espaco) {
      // Corta "no Teatro X" do nome da sala.
      const i = normalizar(resto).search(new RegExp(`\\s+(?:no|na|em|do|da)\\s+(?:o\\s+|a\\s+)?${normalizar(espaco.titulo).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
      if (i >= 0) resto = resto.slice(0, i);
    }
    const alvo = espaco ?? doFoco;
    const nome = limparTitulo(resto.replace(/^(?:(?:chamad[ao]|com o nome|de nome)\s+|(?:o|a)\s+)/i, "")).slice(0, 120);
    return alvo && nome ? { acao: "sala", espaco: alvo.id, nome } : null;
  }

  // Dados do espaço: "o Teatro X fica em Curitiba/PR", "cidade: Curitiba", "endereço Rua XV, 100", "fuso do Acre".
  const fica = f.match(/\b(?:fica|esta|e)\s+em\s+/);
  const cidadeDita = f.match(/\bcidade\b(?:\s+(?:do|da|de)\s+.*?)?\s*(?:e|:|para|passa a ser)\s+/);
  const enderecoDito = f.match(/\bendereco\b(?:\s+(?:do|da|de)\s+.*?)?\s*(?:e|:|para|passa a ser)?\s+(?=\S)/) ?? f.match(/^(?:rua|r\.|avenida|av\.|alameda|travessa|praca|rodovia|estrada)\s/);
  const fusoDito = /\b(?:fuso|horario)\b/.test(f) ? FUSOS.find(([, re]) => re.test(f))?.[0] ?? null : null;
  if (fica || cidadeDita || enderecoDito || fusoDito) {
    const espaco = citado(f);
    if (!espaco) return null;
    let cidade: string | null = null, uf: string | null = null, endereco: string | null = null;
    if (enderecoDito) {
      const inicio = enderecoDito[0].startsWith("rua") || /^(?:r\.|av|alameda|travessa|praca|rodovia|estrada)/.test(enderecoDito[0]) ? 0 : (enderecoDito.index ?? 0) + enderecoDito[0].length;
      endereco = original.slice(inicio).trim().replace(/[.!]+$/, "").slice(0, 300) || null;
    } else if (fica || cidadeDita) {
      const m = (cidadeDita ?? fica)!;
      ({ cidade, uf } = cidadeEUf(original.slice((m.index ?? 0) + m[0].length).replace(/[.!]+$/, "")));
    }
    return cidade || uf || endereco || fusoDito ? { acao: "editar", espaco: espaco.id, cidade, uf, endereco, fuso: fusoDito } : null;
  }

  if (/\barquivad[oa]s?\b/.test(f)) return { acao: "arquivados" };
  const espaco = acharEvento(f, espacos);
  return espaco ? { acao: "informar", espaco: espaco.id } : null;
}

/** A intenção vinda de fora (da IA), conferida campo a campo contra os espaços da loja. */
export function validarIntencaoDeEspaco(bruta: unknown, espacos: readonly EspacoDoAssistente[]): IntencaoDeEspaco | null {
  if (!bruta || typeof bruta !== "object") return null;
  const r = bruta as Record<string, unknown>;
  const espaco = typeof r.espaco === "string" ? espacos.find(e => e.id === r.espaco) ?? null : null;
  const nome = typeof r.nome === "string" ? limparTitulo(r.nome) : "";
  switch (r.acao) {
    case "informar": return espaco ? { acao: "informar", espaco: espaco.id } : null;
    case "arquivados": return { acao: "arquivados" };
    case "colunas": { const colunas = validarColunas(r, COLUNAS_DO_ESPACO); return colunas ? { acao: "colunas", colunas } : null; }
    case "criar": {
      const uf = typeof r.uf === "string" && UFS.has(r.uf.toUpperCase()) ? r.uf.toUpperCase() : null;
      const cidade = typeof r.cidade === "string" ? limparTitulo(r.cidade).slice(0, 120) || null : null;
      return nome ? { acao: "criar", nome, cidade, uf } : null;
    }
    case "renomear": return espaco && nome ? { acao: "renomear", espaco: espaco.id, nome } : null;
    case "setor": {
      const lugares = typeof r.lugares === "number" && Number.isInteger(r.lugares) && r.lugares >= 1 && r.lugares <= MAX_LUGARES ? r.lugares : null;
      const sala = typeof r.sala === "string" && espaco?.salas.some(s => s.id === r.sala) ? r.sala : null;
      return espaco && nome && lugares ? { acao: "setor", espaco: espaco.id, sala, nome: nome.slice(0, 120), lugares } : null;
    }
    case "editar": {
      const texto = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
      const uf = typeof r.uf === "string" && UFS.has(r.uf.toUpperCase()) ? r.uf.toUpperCase() : null;
      const fuso = typeof r.fuso === "string" && FUSOS_VALIDOS.has(r.fuso) ? r.fuso : null;
      const cidade = texto(r.cidade, 120), endereco = texto(r.endereco, 300);
      return espaco && (cidade || uf || endereco || fuso) ? { acao: "editar", espaco: espaco.id, cidade, uf, endereco, fuso } : null;
    }
    case "arquivar": return espaco && typeof r.arquivar === "boolean" ? { acao: "arquivar", espaco: espaco.id, arquivar: r.arquivar } : null;
    case "sala": return espaco && nome ? { acao: "sala", espaco: espaco.id, nome: nome.slice(0, 120) } : null;
    default: return null;
  }
}
