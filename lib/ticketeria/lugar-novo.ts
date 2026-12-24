// O lugar novo, contado de qualquer jeito (Luan, 24/12/2026: "interação amável, simples e semi-lúdica com os locais, multifocal, sem uma única entrada"). Uma frase só
// pode trazer o nome, o endereço colado do mapa, a cidade e o que cabe ali ("Galpão da Lapa, Rua Guaicurus 100, São Paulo, com 12 mesas de 6"), em qualquer ordem; o
// que não veio fica para depois, e só o nome é obrigatório. As partes do lugar são as do leitor da sala (descrever-sala.ts), e o desenho sai delas.
// Só lógica. A tela é components/ticketeria/LugarNovo.tsx. Testes: tests/ticketeria-lugar-novo.test.ts.

import { fraseComoVeio, juntarNomes, limparFrase, plural } from "@/lib/ticketeria/chat-de-tela";
import { desenharPartes, lerDescricaoDaSala, type ParteDaSala, type SetorNoDesenho } from "@/lib/ticketeria/descrever-sala";
import { comCoresCompletas, desenhoVazio, type DesenhoDaSala } from "@/lib/ticketeria/desenho-da-sala";
import { UFS } from "@/lib/ticketeria/eventos";
import { MAX_FILEIRAS, MAX_LUGARES_NA_FILEIRA } from "@/lib/ticketeria/mapa";
import { CAMAROTE_MAX, MESA_MAX, MESA_MIN } from "@/lib/ticketeria/mapa-layout";

/** Uma parte do lugar já com nome próprio: é por ele que a parte e o pedaço do desenho se acham. */
export type ParteDoLugar = ParteDaSala & { nome: string };
export type LugarNovo = { nome: string; endereco: string; cidade: string; uf: string; partes: ParteDoLugar[] };
export const LUGAR_VAZIO: LugarNovo = { nome: "", endereco: "", cidade: "", uf: "", partes: [] };
/** As cidades de verdade com aquele nome (a lista do IBGE), quando a lista já chegou. Mais de uma: são de estados diferentes. */
export type AcharCidade = (nome: string, uf: string | null) => readonly { nome: string; uf: string }[];

const DE_COSTUME = { fileiras: "Plateia", mesa: "Mesas", camarote: "Camarotes", pista: "Pista" } as const;
const SETOR = "(?:plateia|balcao|mezanino|galeria|arquibancada|salao|pista|camarotes?|mesas?|frisas?|gramado|patio|terraco|foyer|deck|area\\s+vip)";
const GENTE = "(?:pessoas?|lugares?|cadeiras?|poltronas?|assentos?|convidad[oa]s?|espectadores?)";
const QUANTOS = "(\\d{1,3}(?:\\.\\d{3})+|\\d{1,3}\\s*mil|\\d{1,6}|mil|cem|duzent[oa]s|trezent[oa]s|quatrocent[oa]s|quinhent[oa]s|seiscent[oa]s|setecent[oa]s|oitocent[oa]s|novecent[oa]s)";
const CENTENAS: Record<string, number> = { cem: 100, duzent: 200, trezent: 300, quatrocent: 400, quinhent: 500, seiscent: 600, setecent: 700, oitocent: 800, novecent: 900 };
/** O que sobra colado no número e não é nome de setor. */
const NAO_E_PARTE = /^(?:cabem?|capacidade|lotacao|publico|lugar|local|espaco|ate|umas?|uns|tem|recebe|comporta|mais)\b/;
const emNumero = (t: string) => { const c = Object.keys(CENTENAS).find(k => t.startsWith(k)); return c ? String(CENTENAS[c]) : t; };

const CABE = "(?:cabem?|comporta|recebe|capacidade\\s+(?:de|para|e)|lotacao\\s+(?:de|e)|publico\\s+de)";
const SEM_UNIDADE = `(?![\\d.])(?!\\s+(?:${GENTE}|fileiras?|filas?|mesas?|mesinhas?|camarotes?|frisas?|em\\s+pe|x\\s|anos|metros|m2)\\b)`;
const AREA = SETOR.replace("|camarotes?|mesas?|frisas?", "");
const RE = {
  naParte: new RegExp(`${QUANTOS}(?:\\s+${GENTE})?(?:\\s+em\\s+pe)?\\s+(?:na|no)\\s+(${AREA})\\b(?:\\s+em\\s+pe)?`, "g"),
  cabeSolto: new RegExp(`\\b${CABE}\\s+${QUANTOS}${SEM_UNIDADE}`, "g"), cabeGente: new RegExp(`\\b${CABE}\\s+(?=${QUANTOS}\\s+${GENTE}\\b)`, "g"), setor: new RegExp(`\\b(${SETOR})\\s+(?:para|pra|de|com)\\s+${QUANTOS}${SEM_UNIDADE}`, "g"),
  mesas: new RegExp(`(^|\\D\\s|^\\s*)mes(?:as|inhas)\\s+(?:para|pra)\\s+${QUANTOS}(?:\\s+${GENTE})?\\b`, "g"), gente: new RegExp(`${QUANTOS}\\s+${GENTE}\\b(?!\\s+(?:em\\s+(?:pe|\\w+\\s+fileiras?)|em\\s+cada|cada|por\\s))`, "g"),
};
/** O número antes de "pessoas" é de cada mesa, fileira ou camarote, e não do lugar todo. */
const DE_CADA_UM = /(?:[\d.]|(?:fileiras?|filas?|mesas?|mesinhas?|camarotes?|frisas?|bangalos?|lounges?|pista|x)\s+(?:de|com|para|pra)\s+(?:cada\s+(?:uma?\s+)?(?:com|de)\s+)?)$/;
const emInteiro = (t: string) => { const n = emNumero(t); return n === "mil" ? 1000 : /mil$/.test(n) ? Number(n.replace(/\s*mil$/, "")) * 1000 : Number(n.replace(/\./g, "")); };

/** "Cabem 300", "plateia para 300", "200 cadeiras", "mesas para 80 pessoas": vira a forma que o leitor da sala conhece. */
function comoGente(frase: string): string {
  const f = limparFrase(frase).replace(/\b(?:umas|uns|cerca\s+de|mais\s+ou\s+menos|por\s+volta\s+de|aproximadamente|ate)\s+(?=\d|mil|cem|\w+(?:c|z|h)ent[oa]s)/g, "")
    .replace(RE.naParte, (tudo: string, n: string, area: string, onde: number, toda: string) => (DE_CADA_UM.test(toda.slice(0, onde)) ? tudo : `${area} de ${emNumero(n)} pessoas`))
    .replace(RE.cabeSolto, (_, n: string) => `${n} pessoas`).replace(RE.cabeGente, "")
    .replace(RE.mesas, (_, a: string, t: string) => { const n = emInteiro(t); return n <= MESA_MAX ? `${a}8 mesas de ${Math.max(MESA_MIN, n)}` : `${a}${Math.min(60, Math.ceil(n / 4))} mesas de 4`; })
    .replace(RE.setor, (_, s: string, n: string) => `${s} de ${n} pessoas`);
  return f.replace(RE.gente, (tudo: string, n: string, onde: number) => (DE_CADA_UM.test(f.slice(0, onde)) ? tudo : `${emNumero(n)} pessoas em pe`));
}

/** O que cabe no lugar, com um nome para cada parte. Null: a frase não fala disso. */
function lerPartes(frase: string): ReturnType<typeof lerDescricaoDaSala> {
  const direto = lerDescricaoDaSala(frase), gente = comoGente(frase), lido = gente === limparFrase(frase) ? direto : lerDescricaoDaSala(gente);
  if (lido?.tipo !== "desenhar") return lido ?? direto;
  // Quem disse só "300 lugares" não falou em gente em pé: é a plateia, sem lugar marcado.
  const emPe = /\bem\s+pe\b|\bpista\b/.test(limparFrase(frase));
  const limpa = limparFrase(frase), bruta = fraseComoVeio(frase);
  // A forma do leitor vem sem acento: o nome volta a ser o que a pessoa escreveu ("Balcão").
  const escrito = (nome: string) => { const i = limpa.length === bruta.length ? limpa.indexOf(limparFrase(nome)) : -1, n = i < 0 ? nome : bruta.slice(i, i + nome.length); return n.charAt(0).toUpperCase() + n.slice(1); };
  return { ...lido, partes: lido.partes.map(p => (p.nome && !NAO_E_PARTE.test(limparFrase(p.nome)) ? { ...p, nome: escrito(p.nome) } : { ...p, nome: p.forma !== "pista" ? null : emPe ? "Pista" : "Plateia" })) };
}

const igual = (a: string, b: string) => limparFrase(a) === limparFrase(b);
/** Cada parte com um nome só dela: "Plateia", "Plateia 2". */
function comNome(partes: readonly ParteDaSala[], outras: readonly ParteDoLugar[] = []): ParteDoLugar[] {
  const prontas: ParteDoLugar[] = [];
  for (const p of partes) {
    const base = (p.nome ?? DE_COSTUME[p.forma]).slice(0, 110);
    let nome = base;
    for (let n = 2; [...outras, ...prontas].some(x => igual(x.nome, nome)); n++) nome = `${base} ${n}`;
    prontas.push({ ...p, nome });
  }
  return prontas;
}
/** As partes que chegaram junto das que já havia: a de mesmo nome e forma é a mesma, com o número novo ("mais 4 mesas" soma). */
export function juntarPartes(antes: readonly ParteDoLugar[], novas: readonly ParteDaSala[], somar = false): ParteDoLugar[] {
  let r = [...antes];
  for (const p of novas) {
    const nome = p.nome ?? DE_COSTUME[p.forma], i = r.findIndex(x => igual(x.nome, nome) && x.forma === p.forma);
    if (i < 0) { r = [...r, ...comNome([p], r)]; continue; }
    const x = r[i];
    r[i] = somar && x.forma !== "fileiras" && x.forma !== "pista" && p.forma === x.forma ? { ...x, quantos: x.quantos + p.quantos } : somar && x.forma === "pista" && p.forma === "pista" ? { ...x, pessoas: x.pessoas + p.pessoas } : { ...p, nome: x.nome };
  }
  return r;
}
/** As partes de um começo pronto ("Teatro"), por cima do que havia. */
export function partesDaFrase(frase: string): ParteDoLugar[] { const p = lerPartes(frase); return p?.tipo === "desenhar" ? comNome(p.partes) : []; }

// ─── A frase ────────────────────────────────────────────────────────────────

const RUA = /^(?:rua|r\.|avenida|av\.?|alameda|al\.|travessa|tv\.|praça|praca|pç\.|largo|rodovia|rod\.|estrada|estr\.|quadra|ladeira|viela|via|km|sq[ns]\b|cl[ns]\b)\s*\S/iu;
const CONTINUA_A_RUA = /^(?:n[ºo°.]?\s*)?\d[\w/]*(?:\s*[-–]\s*\S.*)?$|^(?:s\/?n|bairro|bloco|loja|sala|conjunto|cj\.?|andar|lote|galp[ãa]o\s+\d|km)\b/iu;
const CEP = /\b\d{5}-?\d{3}\b/;
/** "Endereço: Bom Retiro": o que vier é onde fica, nunca o nome. */
const SO_ONDE = /^endere[çc]o\s*(?::|[ée]\s)\s*/i;
const PAIS = /^(?:brasil|brazil)$/i;
const CHAMADO = "(?:(?:que\\s+)?(?:se\\s+)?cham(?:ad[oa]|a-se|a)(?:\\s+de)?|(?:de|com\\s+o)\\s+nome(?:\\s+de)?|[ée](?=\\s)|:)";
const PEDIDO = new RegExp(`^(?:(?:(?:eu\\s+)?(?:quero|queria|vou|vamos|pode)\\s+)?(?:criar?|crie|cadastrar?|cadastre|adicion(?:ar|e)|p[ôo](?:r|e|nha)|usar)\\s+(?:(?:um|uma|o|a)\\s+)?(?:nov[oa]\\s+)?(?:(?:lugar|local|espa[çc]o)\\s+(?:nov[oa]\\s+)?)?(?:${CHAMADO}\\s*)?|(?:(?:um|uma|o|a)\\s+)?(?:nov[oa]\\s+)?(?:lugar|local|espa[çc]o)\\s*(?:nov[oa]\\s*)?${CHAMADO}\\s*)`, "iu");
const RENOMEIA = /^(?:(?:o\s+)?nome\s+(?:[ée]|:)|(?:se\s+)?cham(?:a|e|a-se)(?:\s+de)?|mud[ae]\s+o\s+nome\s+para)\s+/iu;
const SO_O_TIPO = /^(?:um |uma |o |a )?(?:teatro|cinema|galpao|casa|casa de shows?|bar|espaco|lugar|local|sala|auditorio|arena|ginasio|clube|salao|praca|parque|estadio|centro cultural|livraria|igreja|escola)$/;
const COMECA_O_QUE_CABE = /\s+(?:com|que\s+tem|que\s+cabem?|tem|e\s+tem|cabem?|para|pra|onde\s+cabem?|comporta|recebe|e\s+cabem?)\s+/giu;

export const cidadeComUf = (t: string): { cidade: string; uf: string } | null => {
  const m = /^(?:em\s+|na\s+cidade\s+de\s+)?([\p{L}][\p{L} .'’-]*?)\s*(?:\s[-–]\s|[/(]\s*|\s+-|-\s+|\s)([A-Za-z]{2})\)?$/u.exec(t.trim()), uf = m?.[2].toUpperCase();
  // Sem traço nem barra, só vale em maiúsculas: "Casa do Pa" não é o Pará.
  if (!m || !uf || /\sem\s/i.test(m[1]) || !(UFS as readonly string[]).includes(uf) || (!/[-–/(]/.test(t.slice(m[1].length)) && m[2] !== uf)) return null;
  return { cidade: m[1].trim(), uf };
};

export type PerguntaDoLugar = { pergunta: string; opcoes: { rotulo: string; frase: string }[] };
const qualEstado = (c: ReturnType<AcharCidade>): PerguntaDoLugar => ({ pergunta: `${c[0].nome} de qual estado?`, opcoes: c.map(e => ({ rotulo: e.uf, frase: `${e.nome}/${e.uf}` })) });
export type LeituraDoLugar =
  | { tipo: "mudou"; lugar: LugarNovo; /** O que entrou, em palavras: "nome, cidade e 72 lugares". */ feito: string; /** Há mais de uma cidade com esse nome: falta dizer o estado. */ falta?: PerguntaDoLugar }
  | { tipo: "duvida"; pergunta: string; opcoes: { rotulo: string; frase: string }[]; /** Falou de lugares ou mesas de um jeito que a leitura não alcança: vale tentar com a IA. */ sala: boolean };

export const EXEMPLOS_DE_LUGAR = ["Galpão da Lapa, com 12 mesas de 6", "Teatro com plateia de 300 e balcão de 80", "Cabem 500 pessoas em pé"] as const;

/** Põe no lugar o que a frase conta. Nunca devolve nada: o que não dá para saber vira uma pergunta com respostas prontas. */
export function contarDoLugar(antes: LugarNovo, frase: string, achar: AcharCidade = () => []): LeituraDoLugar {
  const inteira = frase.normalize("NFC").replace(/[“”"]/g, "").replace(/[\r\n\t]+/g, ", ").replace(/\s+/g, " ").trim().replace(/[.!]+$/, "").trim();
  const naoSei = (sala: boolean): LeituraDoLugar => ({ tipo: "duvida", sala, pergunta: "Conte o nome, o endereço ou o que cabe ali. Por exemplo:", opcoes: EXEMPLOS_DE_LUGAR.map(x => ({ rotulo: x, frase: x })) });
  // O link do mapa: o comprido traz o nome do lugar; o encurtado não traz nada que dê para ler.
  if (/https?:\/\//i.test(inteira)) {
    const nome = /\/maps\/place\/([^/@?\s]+)/.exec(inteira)?.[1];
    try { if (nome) return contarDoLugar(antes, decodeURIComponent(nome.replace(/\+/g, " ")).replace(/\?/g, ""), achar); } catch { /* link quebrado: pergunta */ }
    return { ...naoSei(false), pergunta: "Do link não consigo ler o endereço. Cole o endereço escrito ou conte assim:" } as LeituraDoLugar;
  }
  if (!inteira || inteira.includes("?")) return naoSei(false);
  const lugar: LugarNovo = { ...antes }, entrou: string[] = [];
  const pronto = (): LeituraDoLugar => ({ tipo: "mudou", lugar, feito: juntarNomes(entrou) });

  const nomeDito = RENOMEIA.exec(inteira);
  if (nomeDito) { const nome = inteira.slice(nomeDito[0].length).replace(/^para\s+/i, "").trim(); if (nome && !/[,;]/.test(nome) && !/\s(?:com|em|tem)\s/.test(nome)) { lugar.nome = nome.slice(0, 200); entrou.push("nome"); return pronto(); } }

  // Tirar e limpar mexem no que já está desenhado.
  const tudo = lerPartes(inteira);
  if (tudo && tudo.tipo !== "desenhar") {
    lugar.partes = tudo.tipo === "limpar" ? [] : antes.partes.filter(p => p.forma !== tudo.forma);
    entrou.push(lugar.partes.length === antes.partes.length ? "nada para tirar" : "tirado do desenho");
    return pronto();
  }

  // Cada pedaço entre vírgulas é o nome, um trecho do endereço, a cidade ou o que cabe ali.
  const doQueCabe: string[] = [], soltos: string[] = [], endereco: string[] = [];
  let cidade: { cidade: string; uf: string } | null = null, naRua = SO_ONDE.test(inteira);
  /** "Bom Retiro" também é cidade: se outra vem depois, a primeira era o bairro. */
  let talvezBairro: string | null = null, estados: readonly { nome: string; uf: string }[] = [];
  const porCidade = (t: string): boolean => {
    const limpo = t.replace(/^(?:em|na\s+cidade\s+de|cidade:?)\s+/i, "").trim(), com = cidadeComUf(t);
    if (com) { if (talvezBairro) { endereco.push(talvezBairro); talvezBairro = null; } const [certa] = achar(com.cidade, com.uf); estados = []; cidade = { cidade: certa?.nome ?? com.cidade, uf: com.uf }; return true; }
    if (/^[A-Z]{2}$/.test(limpo) && (UFS as readonly string[]).includes(limpo)) { cidade = { cidade: cidade?.cidade ?? "", uf: limpo }; estados = []; return true; }
    const certas = cidade && !talvezBairro ? [] : achar(limpo, null);
    if (certas.length) { if (talvezBairro) endereco.push(talvezBairro); talvezBairro = /^(?:em|na)\s/i.test(t) ? null : limpo; estados = certas.length > 1 ? certas : []; cidade = { cidade: certas[0].nome, uf: certas.length > 1 ? "" : certas[0].uf }; return true; }
    return false;
  };
  const guardar = (pedaco: string) => {
    let t = pedaco.trim().replace(/^[-–]\s*/, "").replace(/^(?:e|fica|que\s+fica)\s+/i, "").trim();
    if (!t || PAIS.test(t)) return;
    const cep = CEP.exec(t);
    if (cep) { const resto = t.replace(cep[0], "").replace(/^\s*(?:cep:?)?\s*[-–]?\s*|\s*(?:cep:?)?\s*[-–]?\s*$/gi, "").trim(); if (resto) guardar(resto); endereco.push(cep[0]); naRua = true; return; }
    // "Teatro Guaíra na Rua XV, 971": o nome antes, a rua depois.
    const naFrase = /\s(?:n[ao]|em|fica\s+n[ao])\s+(?=(?:rua|r\.|avenida|av\.?|alameda|travessa|praça|praca|largo|rodovia|estrada)\s)/iu.exec(t);
    if (naFrase && naFrase.index > 0) { guardar(t.slice(0, naFrase.index)); guardar(t.slice(naFrase.index + naFrase[0].length)); return; }
    t = t.replace(/^(?:n[ao]|endere[çc]o:?)\s+(?=\S)/iu, "");
    // "Praça da Sé", sem número: é o próprio lugar.
    const praca = /^(?:praça|praca|largo|ladeira|quadra)\s/iu.test(t) && !/\d/.test(t) && !soltos.length && !antes.nome;
    if (RUA.test(t) && !praca) {
      const ondeAcaba = /\s+em\s+(?=\p{Lu})/u.exec(t);
      if (ondeAcaba && porCidade(t.slice(ondeAcaba.index + ondeAcaba[0].length))) t = t.slice(0, ondeAcaba.index);
      endereco.push(t);
      naRua = true;
      return;
    }
    if (naRua && CONTINUA_A_RUA.test(t)) { endereco.push(t); return; }
    // O nome vem antes do endereço: a primeira palavra solta só é cidade se disser que é ("em Curitiba", "Curitiba/PR").
    const primeira = !naRua && soltos.length === 0 && !antes.nome && !/^em\s/i.test(t) && t !== inteira;
    if ((!primeira || cidadeComUf(t)) && porCidade(t)) return;
    const comCidade = /^(.+?)\s+(?:em|n[ao]\s+cidade\s+de)\s+(\p{Lu}.*)$/u.exec(t);
    if (comCidade && porCidade(comCidade[2])) { guardar(comCidade[1]); return; }
    if (naRua) endereco.push(t); else soltos.push(t);
  };
  for (const pedaco of inteira.replace(SO_ONDE, "").split(/\s*[,;]\s*/)) {
    if (!pedaco) continue;
    // "Rua dos Pinheiros 300" não é gente: a rua nunca é lida como o que cabe.
    if (!RUA.test(pedaco)) {
      const corte = [...pedaco.matchAll(COMECA_O_QUE_CABE)].find(m => lerPartes(pedaco.slice(m.index).trim())?.tipo === "desenhar" && !lerPartes(pedaco.slice(0, m.index)) && !new RegExp(`(?:^|\\s)(?:${SETOR}|capacidade|lotacao|publico)$`).test(limparFrase(pedaco.slice(0, m.index))));
      if (corte) {
        let cabe = pedaco.slice(corte.index).trim();
        // "... e balcão de 80 em Curitiba": a cidade no fim sai do que cabe.
        const fim = /\s+em\s+(\p{Lu}[^,]*)$/u.exec(cabe);
        if (fim && porCidade(fim[1])) cabe = cabe.slice(0, fim.index);
        doQueCabe.push(cabe);
        guardar(pedaco.slice(0, corte.index));
        continue;
      }
      if (lerPartes(pedaco)?.tipo === "desenhar") { doQueCabe.push(pedaco); continue; }
    }
    guardar(pedaco);
  }

  const partes = doQueCabe.length ? lerPartes(doQueCabe.join(", ")) : null;
  if (partes?.tipo === "desenhar") {
    lugar.partes = partes.doZero ? comNome(partes.partes) : juntarPartes(antes.partes, partes.partes, /^(?:e\s+)?(?:com\s+)?mais\b/.test(limparFrase(doQueCabe[0])));
  }
  const nomes = soltos.map(t => t.replace(PEDIDO, "").replace(/^(?:o|a)\s+(?=\p{Lu})/u, "").trim()).filter(t => t && !SO_O_TIPO.test(limparFrase(t)));
  const falaDaSala = !partes && soltos.some(t => new RegExp(`\\b(?:${GENTE}|${SETOR}|fileiras?|filas?|palco|sentad[oa]s?)\\b`).test(limparFrase(t)) && t.split(" ").length > 3);
  const [primeiro, ...resto] = nomes;
  if (primeiro) {
    if (falaDaSala || primeiro.length > 90) return naoSei(true);
    // Um nome solto quando o lugar já tem nome: pode ser a troca do nome ou o bairro.
    if (antes.nome && !endereco.length && !cidade && !partes) return { tipo: "duvida", sala: false, pergunta: `“${primeiro}” é o quê?`, opcoes: [{ rotulo: "O nome do lugar", frase: `O nome é ${primeiro}` }, { rotulo: "Onde fica", frase: `Endereço: ${primeiro}` }] };
    if (!antes.nome) { lugar.nome = primeiro.charAt(0).toUpperCase() + primeiro.slice(1); entrou.push("nome"); } else endereco.unshift(primeiro);
    // "Casa do Povo, Bom Retiro, São Paulo": o bairro também diz onde fica.
    endereco.push(...resto.filter(t => !endereco.includes(t)));
  }
  if (endereco.length) { lugar.endereco = endereco.join(", ").slice(0, 300); entrou.push("endereço"); }
  if (cidade) { const c: { cidade: string; uf: string } = cidade; lugar.cidade = (c.cidade || antes.cidade).slice(0, 120); lugar.uf = c.uf; entrou.push("cidade"); }
  if (partes) entrou.push(plural(quantosCabem(lugar.partes), "lugar", "lugares"));
  if (entrou.length && estados.length) return { ...pronto(), falta: qualEstado(estados) } as LeituraDoLugar;
  return entrou.length ? pronto() : naoSei(falaDaSala || /\d/.test(inteira));
}

/** A cidade escrita na lacuna: "Curitiba", "Curitiba/PR" ou "Palmas", que pergunta o estado. Fora da lista, vale como foi escrita. */
export function cidadeDita(escrito: string, achar: AcharCidade): { cidade: string; uf: string; falta?: PerguntaDoLugar } {
  const t = escrito.replace(/,\s*([A-Za-z]{2})$/, "/$1").trim(), com = cidadeComUf(t);
  if (com) return { cidade: achar(com.cidade, com.uf)[0]?.nome ?? com.cidade, uf: com.uf };
  const certas = achar(t, null);
  return certas.length > 1 ? { cidade: certas[0].nome, uf: "", falta: qualEstado(certas) } : { cidade: (certas[0]?.nome ?? t).slice(0, 120), uf: certas[0]?.uf ?? "" };
}

// ─── Mexer no desenho ───────────────────────────────────────────────────────

export const quantosDaParte = (p: ParteDaSala): number => (p.forma === "pista" ? p.pessoas : p.forma === "fileiras" ? p.lugares.reduce((a, b) => a + b, 0) : p.quantos * p.lugares);
export const quantosCabem = (partes: readonly ParteDaSala[]) => partes.reduce((s, p) => s + quantosDaParte(p), 0);

/** O que se põe com um toque, no tamanho de costume. */
export const PECAS_DO_LUGAR = [
  { nome: "Fileiras", parte: { forma: "fileiras", nome: null, onde: "depois", estilo: "reto", fileiras: 8, lugares: Array(8).fill(12) as number[] } },
  { nome: "Mesas", parte: { forma: "mesa", nome: null, onde: "depois", quantos: 8, lugares: 4 } },
  { nome: "Camarotes", parte: { forma: "camarote", nome: null, onde: "depois", quantos: 4, lugares: 8 } },
  { nome: "Área livre", parte: { forma: "pista", nome: null, onde: "depois", pessoas: 200 } },
] as const satisfies readonly { nome: string; parte: ParteDaSala }[];
export const comMaisUma = (partes: readonly ParteDoLugar[], parte: ParteDaSala): ParteDoLugar[] => [...partes, ...comNome([parte], partes)];

export const JEITOS_DAS_FILEIRAS = [{ v: "reto", r: "Direto" }, { v: "corredor", r: "Com corredor" }, { v: "tres", r: "Dois corredores" }, { v: "leque", r: "Em leque" }] as const;
export type MedidaDaParte = { chave: "quantos" | "lugares" | "pessoas"; rotulo: string; valor: number; passo: number; min: number; max: number };
/** Os números que mudam uma parte, na ordem em que se pensa neles. */
export function medidasDaParte(p: ParteDoLugar): MedidaDaParte[] {
  if (p.forma === "pista") return [{ chave: "pessoas", rotulo: "Pessoas", valor: p.pessoas, passo: p.pessoas >= 1000 ? 100 : p.pessoas >= 200 ? 50 : 10, min: 1, max: 200_000 }];
  if (p.forma === "fileiras") return [{ chave: "quantos", rotulo: "Fileiras", valor: p.fileiras, passo: 1, min: 1, max: MAX_FILEIRAS }, { chave: "lugares", rotulo: "Em cada", valor: Math.max(...p.lugares), passo: 1, min: 1, max: MAX_LUGARES_NA_FILEIRA }];
  return [{ chave: "quantos", rotulo: p.forma === "mesa" ? "Mesas" : "Camarotes", valor: p.quantos, passo: 1, min: 1, max: 60 }, { chave: "lugares", rotulo: "Em cada", valor: p.lugares, passo: 1, min: p.forma === "mesa" ? MESA_MIN : 1, max: p.forma === "mesa" ? MESA_MAX : CAMAROTE_MAX }];
}
export function comMedida(p: ParteDoLugar, chave: MedidaDaParte["chave"], n: number): ParteDoLugar {
  if (p.forma === "pista") return { ...p, pessoas: n };
  if (p.forma !== "fileiras") return { ...p, [chave]: n };
  // Mais uma fileira nasce igual à última; o número por fileira vale para todas.
  return chave === "quantos" ? { ...p, fileiras: n, lugares: Array.from({ length: n }, (_, i) => p.lugares[i] ?? p.lugares.at(-1) ?? 1) } : { ...p, lugares: Array(p.fileiras).fill(n) as number[] };
}
/** Trocar o nome sem dois iguais. */
export const comNomeNovo = (partes: readonly ParteDoLugar[], de: string, para: string): ParteDoLugar[] => { const nome = para.trim().slice(0, 120); return !nome || partes.some(p => p.nome !== de && igual(p.nome, nome)) ? [...partes] : partes.map(p => (p.nome === de ? { ...p, nome } : p)); };

export type LugarDesenhado = { desenho: DesenhoDaSala; setores: SetorNoDesenho[]; avisos: string[] };
/** O desenho das partes, do zero a cada mudança: ele nunca fica diferente do que está escrito. */
export function desenharLugar(partes: readonly ParteDoLugar[]): LugarDesenhado {
  if (!partes.length) return { desenho: desenhoVazio(), setores: [], avisos: [] };
  const r = desenharPartes(desenhoVazio(), { tipo: "desenhar", partes: [...partes], doZero: true }, []);
  return { desenho: comCoresCompletas(r.desenho, r.novos), setores: r.novos, avisos: r.avisos };
}
