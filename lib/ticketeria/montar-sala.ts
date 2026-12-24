// MONTAR A SALA com as mãos (Luan, 24/12/2026: "mais fácil de usar, mais amável, um prazerzinho de montar"): as peças (fileiras, mesa, camarote, pista) entram na sala já com
// nome e cor, encostam umas nas outras sem ficar por cima, alinham sozinhas com as vizinhas e crescem ao puxar a borda. Aqui só as contas; quem desenha é components/ticketeria/MapaDeMontar.tsx.
// Uma escolha é o id de um bloco ou "area:<setor>", como no resto do mapa. Testes em tests/ticketeria-montar-sala.test.ts.

import { limparFrase, plural } from "@/lib/ticketeria/chat-de-tela";
import { desenharPartes, idDeRascunho, type ParteDaSala } from "@/lib/ticketeria/descrever-sala";
import { ajustarPista, atribuirSetor, comCoresCompletas, comPalcoDoDesenho, lugaresPorSetor, resolverConflitos, type AreaDoDesenho, type DesenhoDaSala } from "@/lib/ticketeria/desenho-da-sala";
import { MAX_FILEIRAS, MAX_LUGARES_NA_FILEIRA, MAX_LUGARES_NO_SETOR, type FileiraDoMapa } from "@/lib/ticketeria/mapa";
import { CAMAROTE_MAX, COLUNAS_MAX, MAX_BLOCOS, calcularLayout, colunasDoCamarote, type Bloco, type Caixa, type FormaDoGrupo } from "@/lib/ticketeria/mapa-layout";
import { comColunasDoGrupo, comLugaresDoGrupo, encaixa, maisLugaresNoBloco, maisUmaFileira, menosUmaFileira } from "@/lib/ticketeria/mapa-layout-editor";

export type Peca = "fileiras" | "mesa" | "camarote" | "pista";
/** `novo`: ainda em rascunho, criado só quando a sala é salva. `fora`: é uma lista de fileiras que não cabe no desenho e segue como está. */
export type SetorDaMontagem = { id: string; nome: string; numerado: boolean; lugares: number; novo?: true; fora?: true };
/** Tudo o que Desfazer devolve de uma vez: o desenho e os setores (nome, pessoas da pista e os que ainda são rascunho). */
export type Montagem = { d: DesenhoDaSala; setores: SetorDaMontagem[] };

export const areaDaEscolha = (escolha: string | null) => (escolha?.startsWith("area:") ? escolha.slice(5) : null);
export const escolhaDaArea = (setor: string) => `area:${setor}`;
const formaDe = (b: Bloco): FormaDoGrupo | "fileiras" => b.grupo?.forma ?? "fileiras";
const mesmo = (a: string, b: string) => limparFrase(a) === limparFrase(b);

/** As peças iguais do mesmo setor (as 16 mesas, os três blocos da plateia), a escolhida incluída. Uma pista é sempre uma só. */
export function irmaosDe(d: DesenhoDaSala, escolha: string): string[] {
  const b = d.blocos.find(x => x.id === escolha);
  return b ? d.blocos.filter(x => x.setor === b.setor && formaDe(x) === formaDe(b)).map(x => x.id) : [escolha];
}

/** Só os setores que valem: os que o banco já tem e os rascunhos que estão no desenho. */
export function setoresVivos({ d, setores }: Montagem): SetorDaMontagem[] {
  const usados = new Set([...d.blocos.map(b => b.setor), ...d.areas.map(a => a.setor)]);
  return setores.filter(s => !s.novo || usados.has(s.id));
}

/** Quantas pessoas cabem na sala desenhada: os lugares e a gente das pistas. */
export const totalDaSala = ({ d, setores }: Montagem) => [...lugaresPorSetor(d).values()].reduce((a, b) => a + b, 0) + d.areas.reduce((s, a) => s + (setores.find(x => x.id === a.setor)?.lugares ?? 0), 0);

// ─── Espaço entre as peças ──────────────────────────────────────────────────

/** Uma peça (ou várias, que andam juntas) como obstáculo: onde estão os lugares e os retângulos dela. */
type Corpo = { ids: readonly string[]; pontos: readonly { x: number; y: number }[]; areas: readonly AreaDoDesenho[]; caixa: Caixa };
/** Mais perto que isto, está por cima. Quando precisa se afastar, a peça só para com esta outra distância, para sobrar passagem. */
const EM_CIMA = 0.95, COM_FOLGA = 2;
/** Entre setores diferentes ainda cabe o nome do de cima: ao crescer, a vizinha se afasta antes de o nome cair em cima dela. */
const PERTO_DO_NOME = 2.4, COM_NOME = 3.4;
const setorDaPeca = (d: DesenhoDaSala, id: string) => areaDaEscolha(id) ?? d.blocos.find(b => b.id === id)?.setor ?? null;

function corpoDe(d: DesenhoDaSala, ids: readonly string[]): Corpo {
  const blocos = d.blocos.filter(b => ids.includes(b.id)), areas = d.areas.filter(a => ids.includes(escolhaDaArea(a.setor)));
  const { lugares, grupos } = calcularLayout({ versao: 1, blocos, palco: null });
  // O tampo da mesa também ocupa espaço.
  const pontos = [...lugares.map(l => ({ x: l.x, y: l.y })), ...grupos.map(g => ({ x: g.x, y: g.y }))];
  const xs = [...pontos.flatMap(p => [p.x - 0.5, p.x + 0.5]), ...areas.flatMap(a => [a.x, a.x + a.largura])], ys = [...pontos.flatMap(p => [p.y - 0.5, p.y + 0.5]), ...areas.flatMap(a => [a.y, a.y + a.altura])];
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const x of xs) { if (x < x0) x0 = x; if (x > x1) x1 = x; }
  for (const y of ys) { if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return { ids, pontos, areas, caixa: { x0, x1, y0, y1 } };
}

/** O retângulo que cobre estas peças. */
export const caixaDe = (d: DesenhoDaSala, ids: readonly string[]): Caixa => corpoDe(d, ids).caixa;
const todasAsPecas = (d: DesenhoDaSala) => [...d.blocos.map(b => b.id), ...d.areas.map(a => escolhaDaArea(a.setor))];

/** Os lugares de um corpo numa grade, para achar os vizinhos sem comparar todos com todos. */
function gradeDe(c: Corpo) {
  const grade = new Map<string, { x: number; y: number }[]>();
  for (const p of c.pontos) { const k = `${Math.floor(p.x / 2)}|${Math.floor(p.y / 2)}`, l = grade.get(k); if (l) l.push(p); else grade.set(k, [p]); }
  return grade;
}
type Obstaculo = Corpo & { grade: ReturnType<typeof gradeDe> };

/** A peça `a`, deslocada, encosta em `b`? */
function encosta(a: Corpo, b: Obstaculo, dx: number, dy: number, distancia: number): boolean {
  const f = distancia, A = a.caixa, B = b.caixa;
  if (A.x0 + dx - f > B.x1 || B.x0 - f > A.x1 + dx || A.y0 + dy - f > B.y1 || B.y0 - f > A.y1 + dy) return false;
  const daArea = distancia - 0.45, entreAreas = distancia - EM_CIMA;
  for (const p of a.pontos) {
    const x = p.x + dx, y = p.y + dy;
    if (b.areas.some(r => x > r.x - daArea && x < r.x + r.largura + daArea && y > r.y - daArea && y < r.y + r.altura + daArea)) return true;
    if (x + f < B.x0 || x - f > B.x1 || y + f < B.y0 || y - f > B.y1) continue;
    const cx = Math.floor(x / 2), cy = Math.floor(y / 2);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const o of b.grade.get(`${cx + i}|${cy + j}`) ?? []) if (Math.hypot(o.x - x, o.y - y) < f - 1e-6) return true;
  }
  for (const r of a.areas) {
    const x = r.x + dx, y = r.y + dy;
    if (b.pontos.some(p => p.x > x - daArea && p.x < x + r.largura + daArea && p.y > y - daArea && p.y < y + r.altura + daArea)) return true;
    if (b.areas.some(o => x < o.x + o.largura + entreAreas && o.x < x + r.largura + entreAreas && y < o.y + o.altura + entreAreas && o.y < y + r.altura + entreAreas)) return true;
  }
  return false;
}

const centesimo = (v: number) => { const r = Math.round(v * 100) / 100; return r === 0 ? 0 : r; };
const limita = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Leva as peças juntas, sem mudar a distância entre elas. */
export function deslocar(d: DesenhoDaSala, ids: readonly string[], dx: number, dy: number): DesenhoDaSala {
  if (dx === 0 && dy === 0) return d;
  return {
    ...d,
    blocos: d.blocos.map(b => (ids.includes(b.id) ? { ...b, x: limita(centesimo(b.x + dx), -500, 500), y: limita(centesimo(b.y + dy), -500, 500) } : b)),
    areas: d.areas.map(a => (ids.includes(escolhaDaArea(a.setor)) ? { ...a, x: limita(centesimo(a.x + dx), -500, 500), y: limita(centesimo(a.y + dy), -500, 500) } : a)),
  };
}

// Primeiro para baixo e para os lados: para cima está o palco.
const DIRECOES = [[0, 1], [1, 0], [-1, 0], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]] as const;

/** A peça solta em cima de outra escorrega para o lugar livre mais perto. Livre, fica onde está. */
export function pousar(d: DesenhoDaSala, ids: readonly string[]): DesenhoDaSala {
  const dela = corpoDe(d, ids), outros: (Obstaculo & { folga: number })[] = todasAsPecas(d).filter(id => !ids.includes(id)).map(id => { const c = corpoDe(d, [id]); return { ...c, grade: gradeDe(c), folga: setorDaPeca(d, id) === setorDaPeca(d, ids[0]) ? COM_FOLGA : COM_NOME }; });
  const livre = (dx: number, dy: number, comFolga: boolean) => !outros.some(o => encosta(dela, o, dx, dy, comFolga ? o.folga : EM_CIMA));
  if (livre(0, 0, false)) return d;
  for (let r = 0.5; r <= 120; r += 0.5) for (const [x, y] of DIRECOES) if (livre(encaixa(x * r), encaixa(y * r), true)) return deslocar(d, ids, encaixa(x * r), encaixa(y * r));
  return d;
}

/** A peça cresceu: quem ela alcançou dá um passo para o lado, e empurra o seguinte. */
export function abrirEspaco(d: DesenhoDaSala, ids: readonly string[]): DesenhoDaSala {
  let atual = d;
  const fila: (readonly string[])[] = [ids];
  for (let voltas = 0; fila.length > 0 && voltas < 300; voltas++) {
    const quem = fila[0], c = corpoDe(atual, quem), a: Obstaculo = { ...c, grade: gradeDe(c) };
    let empurrou = false;
    for (const id of todasAsPecas(atual)) {
      if (quem.includes(id) || ids.includes(id)) continue;
      const b = corpoDe(atual, [id]), mesmoSetor = setorDaPeca(atual, id) === setorDaPeca(atual, quem[0]);
      if (!encosta(b, a, 0, 0, mesmoSetor ? EM_CIMA : PERTO_DO_NOME)) continue;
      const ox = Math.min(a.caixa.x1, b.caixa.x1) - Math.max(a.caixa.x0, b.caixa.x0), oy = Math.min(a.caixa.y1, b.caixa.y1) - Math.max(a.caixa.y0, b.caixa.y0);
      const deLado = ox <= oy, sentido = (deLado ? b.caixa.x0 + b.caixa.x1 - a.caixa.x0 - a.caixa.x1 : b.caixa.y0 + b.caixa.y1 - a.caixa.y0 - a.caixa.y1) < 0 ? -1 : 1;
      let passo = 0.5;
      while (passo < 200 && encosta(b, a, deLado ? passo * sentido : 0, deLado ? 0 : passo * sentido, mesmoSetor ? COM_FOLGA : COM_NOME)) passo += 0.5;
      atual = deslocar(atual, [id], deLado ? passo * sentido : 0, deLado ? 0 : passo * sentido);
      fila.push([id]);
      empurrou = true;
      break;
    }
    if (!empurrou) fila.shift();
  }
  return atual;
}

/** Arruma o que ficou torto de uma vez: peça em cima de peça e curva fechada demais. */
export function ajeitar(d: DesenhoDaSala): DesenhoDaSala {
  let atual: DesenhoDaSala = { ...d, blocos: d.blocos.map(comCurvaPossivel) };
  for (const id of todasAsPecas(atual)) atual = pousar(atual, [id]);
  return acabar(atual);
}

/** O que toda mudança pede no fim: nenhuma fileira repetida e o palco de novo na frente de tudo. */
export function acabar(d: DesenhoDaSala): DesenhoDaSala {
  if (d.blocos.length + d.areas.length === 0) return d.palco ? { ...d, palco: null } : d;
  return comPalcoDoDesenho(resolverConflitos(d.palco ? d : { ...d, palco: { x: 0, y: 0, largura: 6, altura: 1.6, rotulo: "Palco" } }));
}

// ─── Alinhar ao arrastar ────────────────────────────────────────────────────

export type Guias = { x: number | null; y: number | null };

/** O deslocamento pedido, puxado para alinhar com o meio ou com a borda de uma vizinha que esteja a menos de `perto`. As guias dizem por onde passa a linha. */
export function alinhar(d: DesenhoDaSala, ids: readonly string[], dx: number, dy: number, perto: number): { dx: number; dy: number; guias: Guias } {
  const c = caixaDe(d, ids), outras = todasAsPecas(d).filter(id => !ids.includes(id)).map(id => caixaDe(d, [id]));
  // O meio da sala conta como vizinha: é ali que fica o palco.
  const sala = outras.length ? { x0: Math.min(...outras.map(o => o.x0)), x1: Math.max(...outras.map(o => o.x1)) } : null;
  const eixo = (a0: number, a1: number, delta: number, linhas: readonly number[][]) => {
    let melhor: { ajuste: number; linha: number } | null = null;
    // O meio com o meio primeiro, depois as bordas; empate fica com quem veio antes.
    for (const [de, para] of [[(a0 + a1) / 2, 1], [a0, 0], [a1, 2]] as const) for (const l of linhas) {
      const ajuste = l[para] - (de + delta);
      if (Math.abs(ajuste) <= perto && (!melhor || Math.abs(ajuste) < Math.abs(melhor.ajuste) - 0.05)) melhor = { ajuste, linha: l[para] };
    }
    return melhor;
  };
  const x = eixo(c.x0, c.x1, dx, [...(sala ? [[NaN, (sala.x0 + sala.x1) / 2, NaN]] : []), ...outras.map(o => [o.x0, (o.x0 + o.x1) / 2, o.x1])]);
  const y = eixo(c.y0, c.y1, dy, outras.map(o => [o.y0, (o.y0 + o.y1) / 2, o.y1]));
  return { dx: x ? dx + x.ajuste : encaixa(dx), dy: y ? dy + y.ajuste : encaixa(dy), guias: { x: x?.linha ?? null, y: y?.linha ?? null } };
}

// ─── Crescer e diminuir ─────────────────────────────────────────────────────

/** Cabe no que o banco guarda: 80 lugares por fileira e 60 fileiras por setor (somando as peças dele), 5.000 lugares por setor. */
function cabe(d: DesenhoDaSala): boolean {
  const fileiras = new Map<string, number>(), nomes = new Map<string, Set<string>>();
  for (const b of d.blocos) for (const f of b.fileiras) {
    const s = b.setor ?? "", k = `${s}|${f.nome}`;
    fileiras.set(k, (fileiras.get(k) ?? 0) + f.lugares);
    nomes.set(s, (nomes.get(s) ?? new Set()).add(f.nome));
  }
  return [...fileiras.values()].every(n => n <= MAX_LUGARES_NA_FILEIRA) && [...nomes.values()].every(n => n.size <= MAX_FILEIRAS) && [...lugaresPorSetor(d).values()].every(n => n <= MAX_LUGARES_NO_SETOR);
}
/** A maior mudança, até a pedida, que ainda cabe. */
function ateCaber(d: DesenhoDaSala, delta: number, muda: (delta: number) => DesenhoDaSala): DesenhoDaSala {
  for (let n = Math.abs(Math.trunc(delta)); n > 0; n--) { const r = muda(n * Math.sign(delta)); if (cabe(r)) return r; }
  return d;
}
const emCada = (d: DesenhoDaSala, ids: readonly string[], f: (d: DesenhoDaSala, id: string) => Pick<DesenhoDaSala, "blocos">): DesenhoDaSala => ids.reduce<DesenhoDaSala>((x, id) => ({ ...x, blocos: f(x, id).blocos }), d);
const comCurvas = (d: DesenhoDaSala, ids: readonly string[]): DesenhoDaSala => ({ ...d, blocos: d.blocos.map(b => (ids.includes(b.id) ? comCurvaPossivel(b) : b)) });

/** `n` fileiras a mais (ou a menos) em cada peça; no camarote, filas de cadeiras; na pista, a altura. */
export function maisFileiras(d: DesenhoDaSala, ids: readonly string[], n: number): DesenhoDaSala {
  const area = areaDaEscolha(ids[0]);
  if (area) return ajustarPista(d, area, 0, n);
  return ateCaber(d, n, k => resolverConflitos(comCurvas(emCada(d, ids, (x, id) => {
    const b = x.blocos.find(q => q.id === id);
    if (b?.grupo?.forma === "mesa") return x;
    if (b?.grupo) { const colunas = colunasDoCamarote(b.fileiras[0].lugares, b.grupo.colunas), filas = Math.max(1, Math.ceil(b.fileiras[0].lugares / colunas) + k); return comLugaresDoGrupo(x, id, Math.min(CAMAROTE_MAX, filas * colunas)); }
    let l: Pick<DesenhoDaSala, "blocos" | "versao" | "palco"> = x;
    for (let i = 0; i < Math.abs(k); i++) l = k > 0 ? maisUmaFileira(l, id) : menosUmaFileira(l, id);
    return l;
  }), ids)));
}

/** `n` lugares a mais (ou a menos) em cada fileira, ou em cada mesa e camarote; na pista, a largura. */
export function maisLugares(d: DesenhoDaSala, ids: readonly string[], n: number): DesenhoDaSala {
  const area = areaDaEscolha(ids[0]);
  if (area) return ajustarPista(d, area, n, 0);
  return ateCaber(d, n, k => comCurvas(emCada(d, ids, (x, id) => {
    const b = x.blocos.find(q => q.id === id);
    return b?.grupo ? comLugaresDoGrupo(x, id, b.fileiras[0].lugares + k) : maisLugaresNoBloco(x, id, k);
  }), ids));
}

/** Puxar o lado do camarote: `n` cadeiras a mais em cada fila, com as mesmas filas. */
export function maisColunas(d: DesenhoDaSala, id: string, n: number): DesenhoDaSala {
  const b = d.blocos.find(x => x.id === id);
  if (b?.grupo?.forma !== "camarote") return d;
  const antes = colunasDoCamarote(b.fileiras[0].lugares, b.grupo.colunas), filas = Math.ceil(b.fileiras[0].lugares / antes), colunas = limita(antes + n, 1, Math.min(COLUNAS_MAX, Math.floor(CAMAROTE_MAX / filas)));
  return emCada(d, [id], x => comColunasDoGrupo(comLugaresDoGrupo(x, id, colunas * filas), id, colunas));
}

// ─── A curva ────────────────────────────────────────────────────────────────

export const CURVA_MAXIMA = 10;
/** O raio mais fechado em que a fileira ainda se lê como fileira: cada ponta a uns 60 graus do meio. */
function raioMinimo(b: Bloco): number {
  return Math.max(0.5, ...b.fileiras.map((f, k) => (f.lugares - 1 + new Set(f.corredores ?? b.corredores ?? []).size * b.larguraCorredor) / 2 / 1.05 - k * b.espacoFileira));
}
const comCurvaPossivel = (b: Bloco): Bloco => (b.raio !== null && b.raio < raioMinimo(b) ? { ...b, raio: Math.ceil(raioMinimo(b) * 2) / 2 } : b);
/** De 0 (reta) a 10 (a mais fechada). */
export const curvaDe = (b: Bloco) => (b.raio === null ? 0 : limita(Math.round((CURVA_MAXIMA * raioMinimo(b)) / b.raio), 1, CURVA_MAXIMA));
export function comCurva(d: DesenhoDaSala, id: string, curva: number): DesenhoDaSala {
  return { ...d, blocos: d.blocos.map(b => (b.id === id && !b.grupo ? { ...b, raio: curva <= 0 ? null : Math.min(1000, Math.ceil(((raioMinimo(b) * CURVA_MAXIMA) / Math.min(CURVA_MAXIMA, curva)) * 2) / 2) } : b)) };
}

// ─── Pôr, repetir e tirar ───────────────────────────────────────────────────

const NOMES: Record<Peca, readonly string[]> = { fileiras: ["Plateia", "Balcão", "Mezanino", "Galeria"], mesa: ["Mesas"], camarote: ["Camarotes"], pista: ["Pista", "Pista premium", "Área em pé"] };
/** Nome de quem fica em pé: um setor por quantidade com outro nome ("Plateia") é de cadeiras que ainda não foram desenhadas. */
const EM_PE = /\b(?:pista|pe|area|gramado|arena|vip|backstage|front)\b/;
const GENTE_DE_PARTIDA = 200, FILEIRAS_DE_PARTIDA = { fileiras: 6, lugares: 14 };

/** O primeiro nome de costume que ninguém usa. */
export function nomeLivre(peca: Peca, setores: readonly Pick<SetorDaMontagem, "nome">[]): string {
  const livre = NOMES[peca].find(n => !setores.some(s => mesmo(s.nome, n)));
  if (livre) return livre;
  for (let n = 2; ; n++) { const nome = `${peca === "fileiras" ? "Setor" : NOMES[peca][0]} ${n}`; if (!setores.some(s => mesmo(s.nome, nome))) return nome; }
}

/** De que setor é a peça nova, e de que tamanho ela nasce: primeiro o que a casa já tem e não foi desenhado; depois, igual à última parecida. */
function parteNova(m: Montagem, peca: Peca): ParteDaSala {
  const vivos = setoresVivos(m), { d } = m, usados = new Set([...d.blocos.map(b => b.setor), ...d.areas.map(a => a.setor)]);
  const ultima = [...d.blocos].reverse().find(b => formaDe(b) === peca), doSetor = ultima ? vivos.find(s => s.id === ultima.setor) : undefined;
  if (peca === "pista") {
    const parado = vivos.find(s => !s.numerado && !usados.has(s.id));
    return { forma: "pista", onde: "depois", nome: parado?.nome ?? nomeLivre("pista", vivos), pessoas: parado?.lugares ?? GENTE_DE_PARTIDA };
  }
  if (peca !== "fileiras") return { forma: peca, onde: "depois", nome: doSetor?.nome ?? nomeLivre(peca, []), quantos: 1, lugares: ultima?.fileiras[0].lugares ?? (peca === "mesa" ? 4 : 6) };
  const semDesenho = vivos.find(s => s.numerado && !s.fora && !usados.has(s.id));
  const porQuantidade = vivos.find(s => !s.numerado && !EM_PE.test(limparFrase(s.nome)) && d.areas.some(a => a.setor === s.id));
  const modelo = ultima ? { fileiras: Math.max(1, Math.min(4, ultima.fileiras.length)), lugares: Math.max(...ultima.fileiras.map(f => f.lugares)) } : FILEIRAS_DE_PARTIDA;
  const conta = porQuantidade ? fileirasPara(porQuantidade.lugares) : Array<number>(modelo.fileiras).fill(modelo.lugares);
  return { forma: "fileiras", onde: "depois", nome: (porQuantidade ?? semDesenho)?.nome ?? nomeLivre("fileiras", vivos), fileiras: conta.length, lugares: conta, estilo: ultima?.fileiras.some(f => f.corredores?.length) ? "corredor" : "reto" };
}
/** 300 pessoas em fileiras de tamanho confortável, sem perder nem criar lugar. Se dá conta redonda (120 = 8 × 15), as fileiras saem iguais. */
function fileirasPara(total: number): number[] {
  const ideal = Math.sqrt(total / 1.6);
  const redondas = Array.from({ length: MAX_FILEIRAS }, (_, i) => i + 1).filter(n => total % n === 0 && total / n <= MAX_LUGARES_NA_FILEIRA && total / n >= n * 0.8 && total / n <= n * 3).sort((a, b) => Math.abs(a - ideal) - Math.abs(b - ideal));
  if (redondas.length > 0) return Array<number>(redondas[0]).fill(total / redondas[0]);
  const n = limita(Math.round(Math.sqrt(total / 1.6)), 1, MAX_FILEIRAS), cheio = Math.min(MAX_LUGARES_NA_FILEIRA * n, total);
  return Array.from({ length: n }, (_, i) => Math.floor(cheio / n) + (i >= n - (cheio % n) ? 1 : 0));
}

export const cabeMais = (d: DesenhoDaSala) => d.blocos.length < MAX_BLOCOS;

/** Onde vai a próxima: ao lado da última igual, começando outra linha quando a sala acaba. */
function aoLado(d: DesenhoDaSala, nova: string, ultima: string, irmas: readonly string[]): DesenhoDaSala {
  const c = caixaDe(d, [nova]), u = caixaDe(d, [ultima]), resto = todasAsPecas(d).filter(id => id !== nova), sala = caixaDe(d, resto), largura = c.x1 - c.x0;
  const limite = sala.x0 + Math.max(sala.x1 - sala.x0, largura * 5 + 1.4 * 4) + 0.1, dela = d.blocos.find(b => b.id === nova);
  const cabeNaLinha = !dela?.grupo || u.x1 + 1.4 + largura <= limite;
  const linha = caixaDe(d, irmas.filter(id => id !== nova));
  const x = cabeNaLinha ? u.x1 + 1.4 + largura / 2 : linha.x0 + largura / 2, y = cabeNaLinha ? (u.y0 + u.y1) / 2 : linha.y1 + 1.4 + (c.y1 - c.y0) / 2;
  return pousar(deslocar(d, [nova], x - (c.x0 + c.x1) / 2, y - (c.y0 + c.y1) / 2), [nova]);
}

/** Põe uma peça na sala, já com setor, cor e um tamanho bom. Sem `ponto`, vai para o lugar natural; com ele, o meio da peça fica ali. Nulo: não cabe mais. */
export function porPeca(m: Montagem, peca: Peca, ponto?: { x: number; y: number }): { m: Montagem; escolha: string } | null {
  if (peca !== "pista" && !cabeMais(m.d)) return null;
  const vivos = setoresVivos(m), parte = parteNova(m, peca), r = desenharPartes(m.d, { tipo: "desenhar", partes: [parte], doZero: false }, vivos);
  const antes = new Set(todasAsPecas(m.d)), escolha = todasAsPecas(r.desenho).find(id => !antes.has(id));
  if (!escolha) return null;
  const setores: SetorDaMontagem[] = [...vivos, ...r.novos];
  let d = comCoresCompletas(r.desenho, setores);
  if (ponto) { const c = caixaDe(d, [escolha]); d = deslocar(d, [escolha], encaixa(ponto.x - (c.x0 + c.x1) / 2), encaixa(ponto.y - (c.y0 + c.y1) / 2)); }
  else {
    const irmas = irmaosDe(d, escolha), ultima = irmas.at(-2);
    if (ultima && peca !== "fileiras") d = aoLado(d, escolha, ultima, irmas);
    // A primeira mesa embaixo da plateia começa a linha pela esquerda, e as seguintes vão preenchendo.
    else if (!ultima && peca !== "fileiras" && peca !== "pista") { const c = caixaDe(d, [escolha]), sala = todasAsPecas(m.d).length ? caixaDe(m.d, todasAsPecas(m.d)) : c; d = pousar(deslocar(d, [escolha], sala.x0 - c.x0, 0), [escolha]); }
  }
  return { m: { d: ponto ? d : acabar(d), setores }, escolha };
}

/** Mais uma igual, ao lado. Várias escolhidas saem juntas, embaixo do que já existe. */
export function repetir(m: Montagem, ids: readonly string[]): { m: Montagem; escolha: string } | null {
  const { d } = m, modelos = d.blocos.filter(b => ids.includes(b.id));
  if (modelos.length === 0 || d.blocos.length + modelos.length > MAX_BLOCOS) return null;
  const usados = new Set(d.blocos.map(b => b.id)), nomes = new Set(d.blocos.flatMap(b => b.fileiras.map(f => f.nome)));
  let n = 0;
  const copias = modelos.map((b): Bloco => {
    let id: string;
    do id = `b${++n}`; while (usados.has(id));
    usados.add(id);
    if (!b.grupo) return { ...b, id };
    const prefixo = b.grupo.forma === "mesa" ? "M" : "C";
    let k = 1;
    while (nomes.has(`${prefixo}${k}`)) k++;
    nomes.add(`${prefixo}${k}`);
    return { ...b, id, fileiras: [{ ...b.fileiras[0], nome: `${prefixo}${k}` }] };
  });
  const novos = copias.map(b => b.id);
  let r: DesenhoDaSala = { ...d, blocos: [...d.blocos, ...copias] };
  if (novos.length === 1) r = aoLado(r, novos[0], ids[0], irmaosDe(d, ids[0]));
  else { const c = caixaDe(d, ids), sala = caixaDe(d, todasAsPecas(d)); r = pousar(deslocar(r, novos, 0, encaixa(sala.y1 + 3 - c.y0)), novos); }
  r = acabar(r);
  return cabe(r) ? { m: { ...m, d: r }, escolha: novos[0] } : null;
}

export function tirar(d: DesenhoDaSala, ids: readonly string[]): DesenhoDaSala {
  return acabar({ ...d, blocos: d.blocos.filter(b => !ids.includes(b.id)), areas: d.areas.filter(a => !ids.includes(escolhaDaArea(a.setor))) });
}

// ─── O setor da peça ────────────────────────────────────────────────────────

/** Troca o nome do setor. Um nome que já é de outro setor de lugares junta as peças nele. Nulo: não dá (o outro é uma pista, ou o nome está vazio). */
export function comNome(m: Montagem, setor: string, nome: string): Montagem | null {
  const limpo = nome.trim().replace(/\s+/g, " ").slice(0, 120), dele = m.setores.find(s => s.id === setor);
  if (!limpo || !dele) return null;
  const outro = setoresVivos(m).find(s => s.id !== setor && mesmo(s.nome, limpo));
  if (outro) return passarPara(m, m.d.blocos.filter(b => b.setor === setor).map(b => b.id), outro.id);
  return { ...m, setores: m.setores.map(s => (s.id === setor ? { ...s, nome: limpo } : s)) };
}

/** Passa as peças para outro setor, ou para um novo (`null`), que nasce com um nome de costume. */
export function passarPara(m: Montagem, ids: readonly string[], setor: string | null): Montagem | null {
  const b = m.d.blocos.find(x => ids.includes(x.id));
  if (!b) return null;
  if (setor) {
    if (m.d.areas.some(a => a.setor === setor)) return null;
    const d = acabar(atribuirSetor(m.d, ids, setor));
    return cabe(d) ? { ...m, d } : null;
  }
  const vivos = setoresVivos(m), nome = nomeLivre(formaDe(b), vivos), novo: SetorDaMontagem = { id: idDeRascunho(nome, vivos.map(s => s.id)), nome, numerado: true, lugares: 1, novo: true }, setores = [...vivos, novo];
  return { d: acabar(atribuirSetor(comCoresCompletas(m.d, setores), ids, novo.id)), setores };
}

export const comPessoas = (m: Montagem, setor: string, pessoas: number): Montagem => ({ ...m, setores: m.setores.map(s => (s.id === setor ? { ...s, lugares: limita(Math.round(pessoas), 1, 200_000) } : s)) });

// ─── Em palavras ────────────────────────────────────────────────────────────

/** "10 fileiras de 20", "Mesa 3 de 4 lugares", "16 mesas", "200 pessoas em pé". */
export function medidaDe({ d, setores }: Montagem, ids: readonly string[]): string {
  const area = areaDaEscolha(ids[0]);
  if (area) return `${plural(setores.find(s => s.id === area)?.lugares ?? 0, "pessoa", "pessoas")} em pé`;
  const blocos = d.blocos.filter(b => ids.includes(b.id)), b = blocos[0];
  if (!b) return "";
  if (b.grupo) return blocos.length > 1 ? plural(blocos.length, b.grupo.forma, `${b.grupo.forma}s`) : `${plural(b.fileiras[0].lugares, "lugar", "lugares")}`;
  if (blocos.length > 1) return plural(blocos.length, "bloco", "blocos");
  const ns = b.fileiras.map(f => f.lugares), min = Math.min(...ns), max = Math.max(...ns);
  return `${plural(ns.length, "fileira", "fileiras")} de ${min === max ? max : `${min} a ${max}`}`;
}
export const lugaresDe = (d: DesenhoDaSala, ids: readonly string[]) => d.blocos.filter(b => ids.includes(b.id)).reduce((t, b) => t + b.fileiras.reduce((s, f) => s + f.lugares, 0), 0);

/** Lugares que alguém já comprou e que saíram do desenho: a sala não pode ser salva sem eles. `mapas`: só os setores que estavam no desenho ao abrir. */
export function vendidosDeFora(d: DesenhoDaSala, mapas: ReadonlyMap<string, readonly FileiraDoMapa[]>): number {
  const aqui = new Set(calcularLayout({ versao: 1, blocos: d.blocos, palco: null }).lugares.map(l => `${l.setor}|${l.fileira}|${l.numero}`));
  let n = 0;
  for (const [setor, fileiras] of mapas) for (const f of fileiras) for (const a of f.assentos) if (a.estado === "ocupado" && !aqui.has(`${setor}|${f.nome}|${a.numero}`)) n++;
  return n;
}

/**
 * Onde escrever o nome de cada setor: embaixo dele; se ali não cabe (a tela é pequena e a sala, grande), ao lado; sem lugar nenhum, em cima da própria peça.
 * `u` é quanto vale um pixel no desenho: o nome tem sempre o mesmo tamanho na tela. `comAlcas`: a peça escolhida, que tem moldura e alças em volta.
 */
export function lugarDosNomes(letreiros: readonly (Caixa & { setor: string; nome: string; comAlcas: boolean })[], pecas: readonly Caixa[], u: number, janela: Caixa): { setor: string; x: number; y: number }[] {
  const bate = (a: Caixa, b: Caixa) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  const ocupado: Caixa[] = [...pecas, ...letreiros.filter(l => l.comAlcas).map(l => ({ x0: l.x0 - 8 * u, x1: l.x1 + 24 * u, y0: l.y0 - 8 * u, y1: l.y1 + 24 * u }))];
  return letreiros.map(l => {
    const w = (l.nome.length * 6.8 + 4) * u, h = 14 * u, cx = (l.x0 + l.x1) / 2, cy = (l.y0 + l.y1) / 2, longe = (l.comAlcas ? 26 : 4) * u;
    const lugares = [{ x: cx, y: l.y1 + longe + h / 2 + u }, { x: l.x1 + longe + 2 * u + w / 2, y: cy }, { x: l.x0 - (l.comAlcas ? 12 : 6) * u - w / 2, y: cy }];
    const caixa = (q: { x: number; y: number }): Caixa => ({ x0: q.x - w / 2, x1: q.x + w / 2, y0: q.y - h / 2, y1: q.y + h / 2 });
    const naTela = (c: Caixa) => c.x0 >= janela.x0 && c.x1 <= janela.x1;
    const onde = lugares.find(q => { const c = caixa(q); return naTela(c) && !ocupado.some(o => bate(c, o)); }) ?? { x: cx, y: cy };
    ocupado.push(caixa(onde));
    return { setor: l.setor, ...onde };
  });
}

/** Setores que já existiam, estavam no desenho e a pessoa tirou: ao salvar, são arquivados. */
export function setoresTirados({ d, setores }: Montagem, noInicio: ReadonlySet<string>): SetorDaMontagem[] {
  const usados = new Set([...d.blocos.map(b => b.setor), ...d.areas.map(a => a.setor)]);
  return setores.filter(s => noInicio.has(s.id) && !usados.has(s.id));
}

/** A frase fala do que se desenha: com o mapa aberto, ela é para ele, mesmo que precise da IA para ser entendida. */
export const falaDoDesenho = (frase: string) => /\b(?:mes(?:a|inha)s?|fileiras?|cadeiras?|poltronas?|camarotes?|frisas?|pistas?|palco|corredor(?:es)?|desenh\w*|leque|arena|em pe|blocos?)\b/.test(limparFrase(frase));
