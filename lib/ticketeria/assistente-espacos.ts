// O assistente pequeno na tela de Espaços (pedido do dono, 18/12/2026): o mesmo jeito do da Programação (lib/ticketeria/assistente.ts).
// A lista de espaços é a resposta: o pedido foca um espaço, mostra os arquivados ou muda um dado (criar espaço, renomear, criar
// setor), e a linha que mudou fica marcada, com "Desfazer". Este arquivo é só lógica: entender a frase sem custo e validar o que
// vem da IA. Rota: app/api/ticketeria/lojas/[id]/assistente-espacos. Testes: tests/ticketeria-assistente.test.ts.

import { acharEvento, limparTitulo, normalizar } from "@/lib/ticketeria/assistente";

export type EspacoDoAssistente = { id: string; titulo: string; arquivado: boolean; salas: { id: string; titulo: string }[] };

export type IntencaoDeEspaco =
  | { acao: "informar"; espaco: string }
  | { acao: "arquivados" }
  | { acao: "criar"; nome: string; cidade: string | null; uf: string | null }
  | { acao: "renomear"; espaco: string; nome: string }
  | { acao: "setor"; espaco: string; sala: string | null; nome: string; lugares: number };

const UFS = new Set("AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" "));
const MAX_LUGARES = 200_000;

/** "1.200" ou "1200" vira 1200; fora de 1 a 200.000, null. */
const lerLugares = (bruto: string) => { const n = Number(bruto.replace(/\./g, "")); return Number.isInteger(n) && n >= 1 && n <= MAX_LUGARES ? n : null; };

/** O atalho local dos espaços. Null quando não entende (aí vai à IA). */
export function acharIntencaoDeEspaco(frase: string, espacos: readonly EspacoDoAssistente[]): IntencaoDeEspaco | null {
  const original = frase.normalize("NFC").trim();
  const f = normalizar(original);
  if (!f) return null;

  const renomear = f.match(/\b(?:renomear|renomeia|renomeie|(?:troca|trocar|troque|muda|mudar|mude) o nome)\b(.*?)\bpara\b/);
  if (renomear) {
    const espaco = acharEvento(renomear[1], espacos);
    const nome = limparTitulo(original.slice((renomear.index ?? 0) + renomear[0].length));
    return espaco && nome ? { acao: "renomear", espaco: espaco.id, nome } : null;
  }

  // Setor: "setor Plateia com 300 lugares no Teatro X", "Pista de 500 lugares no Galpão".
  const lugares = f.match(/\b(\d{1,3}(?:\.\d{3})+|\d{1,6})\s*lugares\b/);
  if (/\bsetor\b/.test(f) || lugares) {
    const espaco = acharEvento(f, espacos);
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
    default: return null;
  }
}
