// O chat da Bilheteria: lê a frase sem IA. Cadastrar abre os campos já preenchidos (quem confirma é a pessoa: sai um e-mail); ligar, desligar e trocar o nome valem na
// hora, com “Desfazer”. Só lógica. Testes: tests/ticketeria-chat-das-telas.test.ts.

import { normalizar } from "@/lib/ticketeria/assistente";
import type { BilheteiroParaLista } from "@/lib/ticketeria/bilheteria";
import { acharPorNome, ehNao, ehSim, fraseComoVeio, limparFrase, type ComumDoChat } from "@/lib/ticketeria/chat-de-tela";

export type PessoaNova = { nome: string; email: string };
export type ContextoDaBilheteria = { pessoas: readonly BilheteiroParaLista[]; /** Os campos de cadastrar estão abertos, com o que já foi escrito. */ novas: readonly PessoaNova[] | null };
export type EntendidoNaBilheteria = ComumDoChat | { tipo: "cadastrar"; pessoas: PessoaNova[] } | { tipo: "acesso"; quem: BilheteiroParaLista[]; ligar: boolean } | { tipo: "renomear"; quem: BilheteiroParaLista; nome: string }
  | { tipo: "copiar" } | { tipo: "procurar"; busca: string } | { tipo: "acessos"; ativo: boolean } | { tipo: "todas" };

const EMAIL = /[^\s@,;:<>()]+@[^\s@,;:<>()]+\.[^\s@,;:<>()]+/g;
const CARGO = "bilheteir\\w*|vendedor\\w*|atendent\\w*|caixa";
const INCLUIR = /\b(?:cadastr\w*|adicion\w*|inclu\w*|convid\w*|registr\w*|inscrev\w*)\b|\bd(?:e|ar|a)\s+acesso\b/;
const INCLUIR_FRACO = /^(?:quero\s+)?(?:cri\w*|coloc\w*|ponh\w*|poe|bot\w*|nov[ao]|mais\s+uma?)\b/;
const NO_COMECO = new RegExp(`^(?:por|favor|pfv|quero|preciso|cadastr\\w*|adicion\\w*|inclu\\w*|convid\\w*|registr\\w*|inscrev\\w*|cri[ae]r?|coloc\\w*|ponh\\w*|poe|bot[ae]\\w*|d[eao]r?|acesso|tambem|nov[ao]s?|mais|uma?|[oae]s?|d[aeo]s?|para|pra|pro|chamad[ao]|nome|${CARGO}|pessoas?|equipe|com|que|se|chama|na|no|bilheteria|e-?mails?|:|-)$`);
const NO_FIM = /^(?:e-?mails?|com|cujo|[oae]s?|[ée]|no|na|para|pra|vender|bilheteria|porta|equipe|como|bilheteir[ao]|vendedor[a]?|nome|:|-|por|favor)$/;

/** Tira das pontas o que não é nome, sem mexer no meio (“Maria das Dores” fica inteira). */
function nomeLimpo(t: string): string {
  const p = t.replace(/[,;:<>()]/g, " ").trim().split(/\s+/).filter(Boolean);
  while (p.length && NO_COMECO.test(normalizar(p[0]))) p.shift();
  while (p.length && NO_FIM.test(normalizar(p[p.length - 1]))) p.pop();
  return p.join(" ").slice(0, 120);
}

/** As pessoas da frase: “Ana Souza, ana@x.com; Carlos, carlos@x.com”, “ana@x.com é a Ana” ou só os nomes. */
export function lerPessoasNovas(frase: string): PessoaNova[] {
  const bruto = frase.normalize("NFC").replace(/[“”"]/g, " ").replace(/\s+/g, " ").trim().replace(/[.!?]+$/, "");
  const emails = [...bruto.matchAll(EMAIL)];
  if (!emails.length) return bruto.split(/\s*[,;]\s*|\s+e\s+/).map(nomeLimpo).filter(Boolean).slice(0, 10).map(nome => ({ nome, email: "" }));
  let de = 0;
  return emails.slice(0, 10).map((m, i) => {
    const antes = nomeLimpo(bruto.slice(de, m.index));
    de = m.index + m[0].length;
    return { nome: antes || (i === emails.length - 1 ? nomeLimpo(bruto.slice(de)) : ""), email: m[0].toLowerCase().replace(/[.]+$/, "") };
  });
}

const DESLIGAR = /\b(?:deslig\w*|bloque\w*|revog\w*|suspend\w*|desativ\w*|demit\w*|cort\w*|tir[aeo]\w*|remov\w*)\b|\bnao\s+(?:trabalh\w*|vend\w*|faz\s+parte|esta|e)\b.*\bmais\b|\bsaiu\b|\bmand\w*\s+embora\b/;
const LIGAR = /\b(?:lig\w*|ativ\w*|reativ\w*|liber\w*|desbloque\w*|devolv\w*)\b|\bvolt\w*\b.*\b(?:vender|trabalhar|equipe|acesso|bilheteria)\b|\bvoltou\b/;
const FORTE = /\b(?:deslig\w*|bloque\w*|revog\w*|suspend\w*|desativ\w*|demit\w*|desbloque\w*|reativ\w*|acesso)\b/;
const SOBRA = new RegExp(`^(?:por|favor|pfv|quero|pode|deslig\\w*|bloque\\w*|revog\\w*|suspend\\w*|desativ\\w*|demit\\w*|cort\\w*|tir[aeo]\\w*|remov\\w*|lig\\w*|ativ\\w*|reativ\\w*|liber\\w*|desbloque\\w*|devolv\\w*|volt\\w*|mand\\w*|embora|vender|trabalh\\w*|vend[ae]\\w*|faz|parte|esta|saiu|nao|mais|aqui|hoje|agora|de|novo|d[aeo]s?|[oa]s?|para|pra|pro|ao|na|no|com|acessos?|login|contas?|equipe|lista|bilheteria|casa|que|ele|ela|pessoas?|${CARGO})$`);

/** Quem a frase cita: null se nenhum nome bate; a parte que não bateu, para perguntar. */
function lerQuem(f: string, pessoas: readonly BilheteiroParaLista[]): { achadas: BilheteiroParaLista[]; faltam: string[]; dubias: BilheteiroParaLista[] } {
  const achadas: BilheteiroParaLista[] = [], faltam: string[] = [];
  let dubias: BilheteiroParaLista[] = [];
  for (const parte of f.split(/\s*[,;]\s*|\s+e\s+/)) {
    const busca = parte.split(" ").filter(p => p && !SOBRA.test(p)).join(" ");
    if (!busca) continue;
    const r = acharPorNome(pessoas, busca, p => [p.nome, p.email]);
    if (r.length === 1) { if (!achadas.includes(r[0])) achadas.push(r[0]); } else if (r.length) dubias = r; else faltam.push(busca);
  }
  return { achadas, faltam, dubias };
}

export function entenderNaBilheteria(frase: string, ctx: ContextoDaBilheteria): EntendidoNaBilheteria | null {
  const f = limparFrase(frase), bruto = fraseComoVeio(frase), { pessoas, novas } = ctx;
  if (!f) return null;
  if (novas) {
    if (ehNao(f)) return { tipo: "fechar" };
    if (ehSim(f) || /^(?:pode\s+)?(?:cadastr\w*|salv\w*|envi\w*|mand\w*)(?:\s+(?:el[ae]s?|tod[ao]s?|agora))?$/.test(f)) return { tipo: "sim" };
  }
  const temEmail = /@/.test(f), umaPergunta = /\?\s*$/.test(frase);
  const duvida = (pergunta: string, opcoes: { rotulo: string; frase: string }[] = []): EntendidoNaBilheteria => ({ tipo: "duvida", pergunta, opcoes });
  const chave = (p: BilheteiroParaLista) => p.email ?? p.nome;

  if (/\b(?:copi\w*|qual|quais|mostr\w*|me\s+(?:da|de|manda)|onde)\b.*\b(?:endereco|link|entra\w*|site)\b/.test(f) && !/\b(?:tir|bloco)\w*/.test(f)) return { tipo: "copiar" };

  // O e-mail é o login: não muda.
  if (/^(?:troqu\w*|troc\w*|mud\w*|corrij\w*|corrig\w*|alter\w*|atualiz\w*)\b.*\be-?mail\b/.test(f)) {
    const novo = bruto.match(EMAIL)?.at(-1)?.toLowerCase(), { achadas } = lerQuem(f.replace(EMAIL, " ").replace(/\b(?:troqu\w*|troc\w*|mud\w*|corrij\w*|corrig\w*|alter\w*|atualiz\w*|e-?mails?|para|pra)\b/g, " ").replace(/\s+/g, " ").trim(), pessoas);
    const p = achadas[0];
    return duvida("O e-mail é o login da pessoa e não muda. Dá para cadastrar o novo e desligar o acesso antigo.", p ? [...(novo && novo !== p.email ? [{ rotulo: `Cadastrar ${p.nome} com ${novo}`, frase: `cadastre ${p.nome}, ${novo}` }] : []), ...(p.ativo ? [{ rotulo: "Desligar o acesso antigo", frase: `desligue o acesso de ${chave(p)}` }] : [])] : []);
  }
  const troca = /^(?:troqu\w*|troc\w*|mud\w*|corrij\w*|corrig\w*|renomei\w*|renome\w*|alter\w*)\s+(?:o\s+nome\s+)?(?:d[aeo]\s+|[ao]\s+)?(.+?)\s+(?:para|pra|por)\s+(.+)$/.exec(f);
  if (troca && !temEmail) {
    const r = acharPorNome(pessoas, troca[1], p => [p.nome, p.email]);
    const nome = bruto.slice(bruto.length - troca[2].length).replace(/^(?:o|a)\s+/i, "").trim().slice(0, 120);
    if (r.length === 1 && nome) return { tipo: "renomear", quem: r[0], nome };
    if (r.length > 1) return duvida(`Achei ${r.length} pessoas. De quem é o nome?`, r.slice(0, 5).map(p => ({ rotulo: `${p.nome}${p.email ? `, ${p.email}` : ""}`, frase: `troque o nome de ${chave(p)} para ${nome}` })));
    if (/\bnome\b|^renom/.test(f)) return duvida(`Não achei “${troca[1]}” na lista.`);
  }

  if (INCLUIR.test(f) || (INCLUIR_FRACO.test(f) && (temEmail || new RegExp(`\\b(?:${CARGO})\\b|\\bpessoa\\b`).test(f) && !/\b(?:grafico|lista|bloco|topo|coluna|vendas)\b/.test(f)))) {
    if (!/\bnao\b/.test(f)) return { tipo: "cadastrar", pessoas: lerPessoasNovas(frase) };
  }
  if (/\b(?:apag\w*|exclu\w*|delet\w*)\b/.test(f)) {
    const { achadas } = lerQuem(f.replace(/\b(?:apag\w*|exclu\w*|delet\w*)\b/g, " ").trim(), pessoas);
    if (achadas.length) return duvida("Ninguém é apagado da lista, porque as vendas da pessoa continuam na conta. Dá para desligar o acesso.", achadas.slice(0, 3).filter(p => p.ativo).map(p => ({ rotulo: `Desligar o acesso de ${p.nome}`, frase: `desligue o acesso de ${chave(p)}` })));
  }

  if (/^(?:quem|quais|mostr\w*|so|somente|apenas|ver|veja)\b.*\b(?:deslig\w*|bloquead\w*|sem\s+acesso|inativ\w*)\b/.test(f)) return { tipo: "acessos", ativo: false };
  if (/^(?:quem|quais|mostr\w*|so|somente|apenas|ver|veja)\b.*\b(?:ligad\w*|com\s+acesso|tem\s+acesso|ativ[ao]s?|pode\s+(?:vender|entrar))\b/.test(f)) return { tipo: "acessos", ativo: true };
  // “Não desligue a Ana” não é ordem de desligar.
  if (!/\bnao\s+(?:deslig|lig|bloque|tir|remov|cort|suspend|ativ|liber)\w*/.test(f) && !umaPergunta) {
    const desligar = DESLIGAR.test(f), ligar = !desligar && LIGAR.test(f);
    if (desligar || ligar) {
      const quais = pessoas.filter(p => p.ativo === desligar);
      if (/\b(?:tod[ao]s|todo\s+mundo|geral|ninguem)\b/.test(f) && (FORTE.test(f) || /\bequipe\b/.test(f))) return quais.length ? { tipo: "acesso", quem: quais, ligar } : duvida(ligar ? "Todos já estão com o acesso ligado." : "Ninguém está com o acesso ligado.");
      const { achadas, faltam, dubias } = lerQuem(f, pessoas);
      if (dubias.length) return duvida(`Achei ${dubias.length} pessoas. Qual delas?`, dubias.slice(0, 5).map(p => ({ rotulo: `${p.nome}${p.email ? `, ${p.email}` : ""}`, frase: `${ligar ? "ligue" : "desligue"} o acesso de ${chave(p)}` })));
      if (faltam.length && (achadas.length || FORTE.test(f))) return duvida(`Não achei “${faltam[0]}” na lista.`, achadas.length ? [{ rotulo: `${ligar ? "Ligar" : "Desligar"} só ${achadas.map(p => p.nome).join(" e ")}`, frase: `${ligar ? "ligue" : "desligue"} o acesso de ${achadas.map(chave).join(" e ")}` }] : quais.slice(0, 4).map(p => ({ rotulo: p.nome, frase: `${ligar ? "ligue" : "desligue"} o acesso de ${chave(p)}` })));
      if (achadas.length) return { tipo: "acesso", quem: achadas, ligar };
      if (/\bacesso\b/.test(f) || /^(?:deslig|bloque)\w*$/.test(f)) return duvida("De quem é o acesso?", quais.slice(0, 5).map(p => ({ rotulo: p.nome, frase: `${ligar ? "ligue" : "desligue"} o acesso de ${chave(p)}` })));
    }
  }

  if (/^(?:mostr\w*|ver|veja|volt\w*\s+(?:para|a))\s+(?:tod[ao]s|todo\s+mundo|(?:a\s+)?lista\s+(?:toda|inteira|completa))$|^(?:tod[ao]s|limp\w*(?:\s+o)?(?:\s+filtro)?)$/.test(f)) return { tipo: "todas" };
  const busca = /^(?:procur\w*|busc\w*|ach\w*|encontr\w*|cade|mostr\w*|ver)\s+(?:[ao]\s+|por\s+)?(.+)$/.exec(f);
  if (busca) { if (acharPorNome(pessoas, busca[1], p => [p.nome, p.email]).length || /^(?:procur|busc|ach|encontr|cade)/.test(f)) return { tipo: "procurar", busca: busca[1] }; }
  else if (acharPorNome(pessoas, f, p => [p.nome, p.email]).length) return { tipo: "procurar", busca: f };
  else if (temEmail && !umaPergunta && !/\bnao\b/.test(f)) return { tipo: "cadastrar", pessoas: lerPessoasNovas(frase) };
  return null;
}
