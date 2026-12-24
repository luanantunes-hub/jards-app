import { normalizar } from "@/lib/ticketeria/assistente";
import { idDoItem, lerMontagem, telaPorId, telaPropria, type Montagem, type TelaMinha } from "@/lib/ticketeria/montagem";
import { PAGINAS_DO_MENU } from "@/lib/ticketeria/menu";

// O que cada pessoa arrumou na Ticketeria (Luan, 23/12/2026: a massa com palitos): o MENU dela, as TELAS que ela criou e o que pediu para a IA LEMBRAR. Fica em
// ticketeria_montagens, na linha dela, com os nomes de `LINHAS`; nada disso é da equipe. Aqui, só as regras, sem banco nem tela: o que vem de fora é conferido, e o
// palito volta sozinho (Início e Financeiro nunca saem do menu). Testes: tests/ticketeria-meu-espaco.test.ts.

export type ItemGuardado = { href: string; fora?: true; /** O nome que a pessoa deu. */ nome?: string };
export type Lembranca = { id: string; texto: string; em: string };
export type MeuEspaco = { menu: ItemGuardado[]; telas: TelaMinha[]; memoria: Lembranca[] };
export type ParteDoEspaco = keyof MeuEspaco;
export const LINHAS: Record<ParteDoEspaco, string> = { menu: "meu:menu", telas: "meu:telas", memoria: "meu:memoria" };
export const VAZIO: MeuEspaco = { menu: [], telas: [], memoria: [] };
export const MAX_TELAS = 8, MAX_LEMBRANCAS = 20, MAX_DA_LEMBRANCA = 200, MAX_DO_NOME = 40;
/** O banco guarda até 40 itens e 20.000 bytes por linha. */
export const CABE = 19_000;
export const tamanho = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length;

const curto = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max).trim() : "");
export const nomeDeTela = (v: unknown) => { const n = curto(v, MAX_DO_NOME).replace(/[.;:,]+$/, ""); return n && n.charAt(0).toUpperCase() + n.slice(1); };
export const novoId = (prefixo = "") => `${prefixo}${Array.from(crypto.getRandomValues(new Uint8Array(8)), b => (b % 36).toString(36)).join("")}`;

// ─── As telas ───────────────────────────────────────────────────────────────

export const enderecoDaTela = (id: string) => `/ingressos/minhas/${id}`;
/** As telas criadas, conferidas. `eventos`: os da loja (null = já conferido). */
export function lerTelas(bruto: unknown, eventos: readonly string[] | null = null): TelaMinha[] {
  const telas: TelaMinha[] = [];
  for (const b of Array.isArray(bruto) ? bruto.slice(0, 40) : []) {
    const o = (b && typeof b === "object" ? b : {}) as Record<string, unknown>;
    const nome = nomeDeTela(o.nome), id = typeof o.id === "string" && o.id !== "minha" && telaPorId(o.id)?.propria ? o.id : null;
    if (!nome || !id || telas.some(t => t.id === id) || telas.length >= MAX_TELAS) continue;
    const padrao = lerMontagem(telaPropria({ id, nome, padrao: [] }), o.padrao, eventos);
    if (padrao.length) telas.push({ id, nome, padrao });
  }
  return telas;
}
/** O mesmo nome não se repete: “Fechamento”, “Fechamento 2”. */
export function nomeLivre(nome: string, telas: readonly TelaMinha[], menos?: string): string {
  const usados = new Set([...telas.filter(t => t.id !== menos).map(t => normalizar(t.nome)), ...PAGINAS_DO_MENU.map(p => normalizar(p.rotulo))]);
  if (!usados.has(normalizar(nome))) return nome;
  for (let n = 2; ; n++) if (!usados.has(normalizar(`${nome} ${n}`))) return `${nome.slice(0, MAX_DO_NOME - 3)} ${n}`;
}

// ─── O menu ─────────────────────────────────────────────────────────────────

export type ItemDoMenu = { href: string; rotulo: string; chamam: readonly string[]; /** Por que não sai. */ fixa?: string; /** Tela criada pela pessoa. */ propria?: true; doMenu?: true };

function todos(telas: readonly TelaMinha[]): ItemDoMenu[] {
  const proprias = telas.map((t): ItemDoMenu => ({ href: enderecoDaTela(t.id), rotulo: t.nome, chamam: [normalizar(t.nome).trim()], propria: true, doMenu: true }));
  const paginas = PAGINAS_DO_MENU.map((p): ItemDoMenu => ({ ...p })), fim = paginas.findIndex(p => p.href === "/ingressos/integracoes");
  // De fábrica, as telas criadas ficam depois das páginas e antes das Configurações.
  return [...paginas.slice(0, fim), ...proprias, ...paginas.slice(fim)];
}

/** O menu guardado, conferido: endereço desconhecido ou repetido fica de fora, e o que não sai fica. */
export function lerMenu(bruto: unknown, telas: readonly TelaMinha[]): ItemGuardado[] {
  const existem = new Map(todos(telas).map(i => [i.href, i])), lido: ItemGuardado[] = [];
  for (const b of Array.isArray(bruto) ? bruto.slice(0, 40) : []) {
    const o = (b && typeof b === "object" ? b : {}) as Record<string, unknown>, item = typeof o.href === "string" ? existem.get(o.href) : undefined;
    if (!item || lido.some(x => x.href === item.href)) continue;
    const nome = item.propria ? "" : nomeDeTela(o.nome);
    lido.push({ href: item.href, ...(o.fora === true && !item.fixa ? { fora: true as const } : {}), ...(nome && nome !== item.rotulo ? { nome } : {}) });
  }
  return lido;
}

/** O menu como aparece e o que está fora dele. O que a pessoa nunca mexeu (uma página nova do Jards, uma tela recém-criada) entra no lugar de fábrica. */
export function montarMenu(espaco: Pick<MeuEspaco, "menu" | "telas">): { dentro: ItemDoMenu[]; fora: ItemDoMenu[] } {
  const itens = todos(espaco.telas), guardado = lerMenu(espaco.menu, espaco.telas), achar = (href: string) => itens.find(i => i.href === href)!;
  const nomeado = (i: ItemDoMenu): ItemDoMenu => { const nome = guardado.find(g => g.href === i.href)?.nome; return nome ? { ...i, rotulo: nome, chamam: [normalizar(nome).trim(), ...i.chamam] } : i; };
  const dentro = guardado.filter(g => !g.fora).map(g => achar(g.href));
  itens.forEach((item, n) => {
    if (!item.doMenu || guardado.some(g => g.href === item.href)) return;
    const antes = itens.slice(0, n).reverse().find(x => dentro.includes(x));
    dentro.splice(antes ? dentro.indexOf(antes) + 1 : 0, 0, item);
  });
  return { dentro: dentro.map(nomeado), fora: itens.filter(i => !dentro.includes(i)).map(nomeado) };
}

/** A ordem nova do menu, pronta para guardar: quem ficou de fora fica marcado, para não voltar sozinho. */
export function guardarMenu(espaco: Pick<MeuEspaco, "menu" | "telas">, hrefs: readonly string[]): ItemGuardado[] {
  const { dentro, fora } = montarMenu(espaco), itens = [...dentro, ...fora], nomes = new Map(espaco.menu.map(g => [g.href, g.nome]));
  const item = (href: string, sai: boolean): ItemGuardado => ({ href, ...(sai ? { fora: true as const } : {}), ...(nomes.get(href) ? { nome: nomes.get(href)! } : {}) });
  const ficam = hrefs.filter((h, n) => itens.some(i => i.href === h) && hrefs.indexOf(h) === n);
  // O palito que faltar volta ao alto.
  const palitos = dentro.filter(i => i.fixa && !ficam.includes(i.href)).map(i => i.href);
  const ordem = [...palitos, ...ficam];
  return [...ordem.map(h => item(h, false)), ...itens.filter(i => !ordem.includes(i.href) && (i.doMenu || nomes.get(i.href))).map(i => item(i.href, true))];
}
export const nomearNoMenu = (menu: readonly ItemGuardado[], espaco: Pick<MeuEspaco, "menu" | "telas">, href: string, nome: string): ItemGuardado[] => {
  const base = menu.some(g => g.href === href) ? [...menu] : guardarMenu(espaco, montarMenu(espaco).dentro.map(i => i.href));
  return lerMenu(base.map(g => (g.href === href ? { ...g, nome } : g)), espaco.telas);
};
export const menuDeFabrica = (espaco: Pick<MeuEspaco, "menu" | "telas">) => JSON.stringify(montarMenu(espaco)) === JSON.stringify(montarMenu({ menu: [], telas: espaco.telas }));

// ─── A memória ──────────────────────────────────────────────────────────────

/** Senha, documento, conta, cartão, e-mail e telefone não ficam guardados nem vão para a IA. */
export function temDadoSensivel(texto: string): boolean {
  const f = normalizar(texto);
  if (/@[\w-]+\.\w|\b(?:senha|cpf|cnpj|rg|token|cvv|codigo\s+de\s+seguranca|chave\s+(?:pix|de\s+api|secreta)|numero\s+d[oa]\s+(?:cartao|conta))\b|\b(?:sk|pk|whsec|acc?t)[-_][\w-]{4,}/.test(f)) return true;
  if (/\b(?:agencia|conta)\s*(?:e|n[o.]*|numero)?\s*:?\s*\d/.test(f)) return true;
  return (f.match(/\+?\(?\d[\d\s./()-]{6,}\d/g) ?? []).some(t => t.replace(/\D/g, "").length >= 8 && !/^\d{1,2}[/.-]\d{1,2}[/.-]\d{4}$/.test(t.trim()));
}
export function lerMemoria(bruto: unknown): Lembranca[] {
  const lidas: Lembranca[] = [];
  for (const b of Array.isArray(bruto) ? bruto.slice(0, 40) : []) {
    const o = (b && typeof b === "object" ? b : {}) as Record<string, unknown>, texto = curto(o.texto, MAX_DA_LEMBRANCA);
    if (texto.length < 3 || temDadoSensivel(texto) || lidas.length >= MAX_LEMBRANCAS || lidas.some(l => normalizar(l.texto) === normalizar(texto))) continue;
    lidas.push({ id: typeof o.id === "string" && /^[a-z0-9]{4,12}$/.test(o.id) && !lidas.some(l => l.id === o.id) ? o.id : `m${lidas.length}${texto.length}`.padEnd(4, "0"), texto, em: typeof o.em === "string" && !Number.isNaN(Date.parse(o.em)) ? o.em : new Date(0).toISOString() });
  }
  return lidas;
}

export const lerParte = { menu: lerMenu, telas: lerTelas, memoria: lerMemoria };

// ─── As versões de uma tela ─────────────────────────────────────────────────

/** Como a tela estava, de `em` até `ate`. */
export type Versao = { em: string; ate: string; montagem: Montagem };
export const linhaDasVersoes = (tela: string) => `versoes:${tela}`;
export const MAX_VERSOES = 12;
/** Uma arrumação dura vários gestos seguidos: só vira versão o que ficou de pé por este tempo. Os gestos do meio, quem volta é o “Desfazer”. */
export const VERSAO_MS = 5 * 60_000;

export function lerVersoes(tela: string, bruto: unknown, eventos: readonly string[] | null = null): Versao[] {
  const t = telaPorId(tela);
  if (!t || !Array.isArray(bruto)) return [];
  return bruto.slice(0, MAX_VERSOES).flatMap((b): Versao[] => {
    const o = (b && typeof b === "object" ? b : {}) as Record<string, unknown>;
    if (typeof o.em !== "string" || typeof o.ate !== "string" || Number.isNaN(Date.parse(o.em)) || Number.isNaN(Date.parse(o.ate)) || !Array.isArray(o.montagem)) return [];
    const montagem = lerMontagem(t, o.montagem, eventos);
    return montagem.length ? [{ em: o.em, ate: o.ate, montagem }] : [];
  });
}
/** As versões depois de uma mudança, a mais nova primeiro; as mais antigas saem quando não cabe. O mesmo array, quando a de antes não vira versão. */
export function guardarVersao(versoes: Versao[], antes: { montagem: Montagem; desde: string }, agora: Date): Versao[] {
  if (agora.getTime() - Date.parse(antes.desde) < VERSAO_MS || !antes.montagem.length) return versoes;
  if (versoes[0] && JSON.stringify(versoes[0].montagem) === JSON.stringify(antes.montagem)) return [{ ...versoes[0], ate: agora.toISOString() }, ...versoes.slice(1)];
  const novas = [{ em: antes.desde, ate: agora.toISOString(), montagem: antes.montagem }, ...versoes].slice(0, MAX_VERSOES);
  while (novas.length > 1 && tamanho(novas) > CABE) novas.pop();
  return novas;
}

/** As telas do Jards que se arrumam, pelo nome que a pessoa vê. */
export const NOMES_DAS_TELAS: Record<string, string> = { inicio: "Início", pedidos: "Pedidos", divulgacao: "Marketing", publico: "Público", recebimentos: "Recebimentos", bilheteria: "Bilheteria", espera: "Lista de espera" };

const DIA_MS = 86_400_000, SEMANA = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];
const diaDe = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
export type PedidoDeVersao = { tipo: "ver" } | { tipo: "anterior" } | { tipo: "dia"; /** AAAA-MM-DD */ dia: string; dito: string };
/** “Mostre as versões”, “volte como estava ontem”, “como era na segunda”, “a versão de 12/12”; null se não é disso. `agora`: para os dias. */
export function lerPedidoDeVersao(frase: string, agora: Date): PedidoDeVersao | null {
  const f = normalizar(frase).replace(/\s+/g, " ").trim().replace(/[.!?]+$/, "");
  const citaVersao = /\b(?:versao|versoes|historico\s+d(?:a|esta|essa)\s+tela)\b/.test(f), volta = /\b(?:volt\w*|restaur\w*|recuper\w*|quero|deix\w*|ponh\w*|traga|traz)\b/.test(f) && /\b(?:como|do\s+jeito\s+que)\s+(?:a\s+tela\s+)?(?:era|estava|tava|ficou)\b/.test(f);
  if (!citaVersao && !volta) return null;
  const atras = (n: number) => diaDe(new Date(agora.getTime() - n * DIA_MS));
  if (/\banteontem\b/.test(f)) return { tipo: "dia", dia: atras(2), dito: "anteontem" };
  if (/\bontem\b/.test(f)) return { tipo: "dia", dia: atras(1), dito: "ontem" };
  if (/\bsemana\s+passada\b|\bha\s+uma\s+semana\b/.test(f)) return { tipo: "dia", dia: atras(7), dito: "na semana passada" };
  const numero = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/.exec(f), so = /\bdia\s+(\d{1,2})\b/.exec(f);
  if (numero || so) {
    const [ano, mes] = diaDe(agora).split("-").map(Number), dia = Number((numero ?? so)![1]);
    let quando = new Date(Date.UTC(Number(numero?.[3] ?? ano), numero ? Number(numero[2]) - 1 : mes - 1, dia, 15));
    if (quando.getTime() > agora.getTime() && !numero?.[3]) quando = numero ? new Date(Date.UTC(ano - 1, Number(numero[2]) - 1, dia, 15)) : new Date(Date.UTC(ano, mes - 2, dia, 15));
    return Number.isNaN(quando.getTime()) ? { tipo: "ver" } : { tipo: "dia", dia: diaDe(quando), dito: numero ? `em ${numero[0]}` : `no dia ${dia}` };
  }
  const semana = SEMANA.findIndex(d => new RegExp(`\\b${d}(?:-feira|\\s+feira)?\\b`).test(f));
  if (semana >= 0) { const hoje = new Date(`${diaDe(agora)}T12:00:00Z`).getUTCDay(), n = (hoje - semana + 7) % 7 || 7; return { tipo: "dia", dia: atras(n), dito: `${semana === 0 || semana === 6 ? "no" : "na"} ${semana === 2 ? "terça" : semana === 6 ? "sábado" : SEMANA[semana]}` }; }
  if (!citaVersao) return null;
  return /\b(?:anterior|de\s+antes|passada|ultima)\b/.test(f) && !/\b(?:mostr\w*|ver|veja|quais|lista)\b/.test(f) ? { tipo: "anterior" } : { tipo: "ver" };
}
/** A versão que valia no fim do dia pedido. "atual": a tela é a mesma desde antes; null: não há registro de tão longe. */
export function versaoDoDia(versoes: readonly Versao[], dia: string, /** Desde quando a tela está como está; null = desde sempre. */ desde: string | null): Versao | "atual" | null {
  const fim = Date.parse(`${dia}T23:59:59-03:00`);
  if (desde === null && !versoes.length) return "atual";
  if (desde !== null && Date.parse(desde) <= fim) return "atual";
  return versoes.find(v => Date.parse(v.em) <= fim) ?? null;
}
/** “hoje, 14h10”, “ontem, 9h”, “12 de dez.” */
export function quandoFoi(iso: string, agora: Date): string {
  const d = new Date(iso), dia = diaDe(d);
  const [h, m] = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d).split(":");
  const hora = `${Number(h)}h${m === "00" ? "" : m}`;
  if (dia === diaDe(agora)) return `hoje, ${hora}`;
  if (dia === diaDe(new Date(agora.getTime() - DIA_MS))) return `ontem, ${hora}`;
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "numeric", month: "short" }).format(d);
}
export const resumoDaMontagem = (m: Montagem) => m.map(idDoItem).join("|");
