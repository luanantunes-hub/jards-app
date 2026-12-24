// O chat de Recebimentos: lê a frase sem IA. Número de conta, documento e código NUNCA vão para a IA nem para a conversa (Luan, 23/12/2026: conta bancária e chave não
// passam pela IA): `temDadoDeConta` barra a frase no navegador e de novo no servidor, e a tela abre o formulário, onde a pessoa digita. Só lógica.
// Testes: tests/ticketeria-chat-das-telas.test.ts.

import { NUMERO, ehNao, ehSim, lerNumero, limparFrase, type ComumDoChat } from "@/lib/ticketeria/chat-de-tela";
import { PARCELAS_MAXIMAS } from "@/lib/ticketeria/estados";

export type SituacaoDosRecebimentos = {
  /** null = ninguém cadastrou a conta ainda. */ conta: "aprovada" | "pendente" | "bloqueada" | null; troca: "sem_codigo" | "confirmada" | null; /** Dá para digitar o código: a troca é de quem está na tela. */ minha: boolean;
  aberto: "cadastro" | "conta" | "codigo" | null; /** Perguntou se cancela a troca. */ cancelando: boolean;
};
export type EntendidoNosRecebimentos = ComumDoChat | { tipo: "parcelas"; n: number } | { tipo: "ver_parcelas" } | { tipo: "cadastrar" } | { tipo: "trocar" } | { tipo: "codigo" } | { tipo: "cancelar_troca" } | { tipo: "quando" } | { tipo: "ver_conta" } | { tipo: "vendas" }
  | { tipo: "seguro"; /** O que se abre para a pessoa digitar. */ abrir: "cadastro" | "conta" | "codigo" | null };

/** A frase traz número de conta, agência, documento, celular ou código: quatro algarismos ou mais que não são data, ano, hora nem valor em reais. */
export function temDadoDeConta(frase: string): boolean {
  const f = limparFrase(frase)
    .replace(/r\$\s*\d[\d.,]*(?:\s*(?:mil|milhao|milhoes))?|\b\d[\d.,]*\s*(?:reais|mil|milhao|milhoes|ingressos|compras|vendas|pessoas)\b/g, " ")
    .replace(/\b\d{1,2}\s*[/.-]\s*\d{1,2}(?:\s*[/.-]\s*(?:20)?\d{2})?\b(?![-./]?\d)/g, " ")
    .replace(/\b(?:19|20)\d{2}\b(?![-./]?\d)/g, m => (/\b(?:agencia|conta|codigo|digito|banco|cpf|cnpj)\b/.test(limparFrase(frase)) ? m : " "));
  if ((f.match(/\d[\d\s./-]*/g) ?? []).some(t => t.replace(/\D/g, "").length >= 4)) return true;
  return /\b(?:agencia|ag|conta|digito|banco)\s*(?:e|n[o.]*|numero)?\s*:?\s*\d{1,}/.test(f);
}

const sem = (o: ComumDoChat & { tipo: "duvida" }) => o;
const VEZES = new RegExp(`\\b(${NUMERO})\\s*(?:x|vez(?:es)?|parcelas?)\\b`);

export function entenderNosRecebimentos(frase: string, s: SituacaoDosRecebimentos): EntendidoNosRecebimentos | null {
  const f = limparFrase(frase);
  if (!f) return null;
  if (temDadoDeConta(frase)) return { tipo: "seguro", abrir: s.troca === "sem_codigo" && s.minha ? "codigo" : s.troca ? null : s.conta === null ? "cadastro" : s.conta === "aprovada" ? "conta" : null };
  if (s.cancelando) { if (ehSim(f)) return { tipo: "sim" }; if (ehNao(f)) return { tipo: "fechar" }; }
  else if (s.aberto && ehNao(f)) return { tipo: "fechar" };

  const troca = /\b(?:troca|mudanca|alteracao)\b/.test(f);
  if (/\b(?:cancel|desist|desfaz|desfac)\w*\b/.test(f) && (troca || /\bconta\b/.test(f))) return { tipo: "cancelar_troca" };
  if (/\bcodigo\b/.test(f) && !/\bbanco\b/.test(f)) return { tipo: "codigo" };

  // O parcelamento. “Tire o parcelamento” pode ser parar de parcelar ou só tirar o bloco da tela: pergunta.
  const fala = /\b(?:parcel\w*|dividi\w*|divid\w*|prestac\w*)\b/.test(f), vezes = VEZES.exec(f) ?? new RegExp(`\\b(?:ate|para|em)\\s+(${NUMERO})$`).exec(fala ? f : "");
  if (/\b(?:so|somente|apenas)\s+(?:[ao]\s+|em\s+)?vista\b|\ba\s+vista\s+(?:so|somente|apenas)\b|\bsem\s+(?:parcel\w*|dividir)\b|\b(?:nao\s+(?:quero|aceit\w*|deix\w*|permit\w*|parcel\w*|divid\w*)|par[ea]\w*\s+de|desativ\w*|deslig\w*|acab\w*\s+com|chega\s+de)\b.*\b(?:parcel\w*|dividi\w*|divid\w*|vezes)\b|^nao\s+parcel\w*/.test(f)) return { tipo: "parcelas", n: 1 };
  if (vezes && (fala || /^\D{0,25}\d*\w*\s*(?:x|vez(?:es)?)$/.test(f) || /\bcartao\b/.test(f)) && !/\b(?:quanto|custa|taxa|juros|ontem|quant[oa]s\s+(?:pessoas|compras))\b/.test(f)) {
    const n = lerNumero(vezes[1]);
    if (n >= 1 && n <= PARCELAS_MAXIMAS) return { tipo: "parcelas", n };
    return sem({ tipo: "duvida", pergunta: `O cartão divide em até ${PARCELAS_MAXIMAS} vezes.`, opcoes: [{ rotulo: `Até ${PARCELAS_MAXIMAS}x`, frase: `parcele em até ${PARCELAS_MAXIMAS}x` }, { rotulo: "Só à vista", frase: "só à vista" }] });
  }
  if (fala && /^(?:tir\w*|remov\w*|esconde\w*)\s+(?:o|as)\s+parcel\w*(?:\s+(?:no|do)\s+cartao)?$/.test(f)) return sem({ tipo: "duvida", pergunta: "Parar de parcelar ou só tirar o bloco desta tela?", opcoes: [{ rotulo: "Só à vista daqui em diante", frase: "só à vista" }, { rotulo: "Tirar o bloco da tela", frase: "tire o bloco do parcelamento" }] });
  if (fala && !/\b(?:tir|remov|escond|suba|desc|lev|mov|topo|fim|final|antes|depois|acima|abaixo|bloco|embaixo|cima)\w*/.test(f) && /\b(?:mud|troc|alter|aument|diminu|ativ|lig|ver|mostr|quero|como|quant|ate|aceit)\w*|^parcel\w*(?:\s+(?:no|do)\s+cartao)?$/.test(f)) return { tipo: "ver_parcelas" };

  if (/\bquando\b.*\b(?:dinheiro|valor|repasse|receb\w*|cai\w*|libera\w*|pag\w*|deposit\w*|entra|sacar|saque)\b|\b(?:que\s+dia|qual\s+(?:o\s+)?(?:dia|prazo|data))\b.*\b(?:cai|receb\w*|libera\w*|repasse|dinheiro|saque)\b|\bprazo\s+(?:de|para|do)\s+(?:receb\w*|repasse|libera\w*|saque)\b/.test(f)) return { tipo: "quando" };
  if (/\bquanto\b.*\b(?:receber|recebi|vendi|vendemos|liberad\w*|retid\w*|tenho|sac\w*|guardad\w*)\b|\b(?:meu\s+|o\s+)?saldo\b|\bvalor(?:es)?\s+(?:liberad|retid)\w*/.test(f) && !/\b(?:evento|mes|semana|por|canal|dia)\b/.test(f)) return { tipo: "vendas" };

  if (/\bconta\b|\bbanco\b|\bchave\s+pix\b|\bonde\s+(?:receb|cai)\w*/.test(f)) {
    if (/^(?:tir\w*|lev\w*|ponh\w*|poe|sub\w*|desc\w*|mov\w*|esconde\w*|remov\w*)\b/.test(f) && !/\b(?:nova|outra)\b/.test(f)) return null;
    if (/\b(?:ver|mostr\w*|qual|quais|como\s+(?:esta|ta|anda)|situacao|status|ativ[ao]u|esta\s+(?:ativa|pronta|aprovada)|aprov\w*)\b/.test(f)) return { tipo: "ver_conta" };
    if (/\b(?:cadastr\w*|adicion\w*|cri\w*|abr\w*|registr\w*|inform\w*|configur\w*|coloc\w*|defin\w*|nova|troc\w*|troqu\w*|mud\w*|alter\w*|atualiz\w*|outr[ao]|corrig\w*|edit\w*)\b|^(?:a\s+)?conta(?:\s+(?:de\s+recebimento|para\s+saques?|bancaria))?$/.test(f)) return s.conta === null ? { tipo: "cadastrar" } : { tipo: "trocar" };
  }
  if (/^(?:quero\s+)?(?:receber|cadastr\w*(?:-me|\s+me)?)(?:\s+(?:o\s+dinheiro|as\s+vendas|o\s+valor(?:\s+das\s+vendas)?))?$/.test(f) && s.conta === null) return { tipo: "cadastrar" };
  return null;
}
