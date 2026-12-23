// Os tentáculos do carregamento da Ticketeria, em contas (sem desenho nem navegador): cada tentáculo é uma linha que sai da base e se curva; a onda corre
// da base para a ponta, então a base quase não mexe e a ponta chega atrasada, como num tentáculo de verdade. A linha ganha corpo (grosso na base, fino na
// ponta) e vira um contorno. São `QUADROS` contornos por volta, e o último é igual ao primeiro: a volta não dá salto.
// Usado por components/ticketeria/PolvoCarregando.tsx (tests/ticketeria-polvo.test.ts).

export type Tentaculo = {
  /** Onde nasce, no desenho de 120 × 80 (abaixo de 80 o desenho é cortado: o tentáculo sai de trás de uma linha). */
  x: number; y: number;
  /** Para onde aponta na base, em graus (0 = para cima, positivo = para a direita). */
  rumo: number;
  comprimento: number;
  /** Meia largura na base. */
  corpo: number;
  /** Quanto a ponta enrola, em graus (positivo = para a direita). */
  enrola: number;
  /** O quanto balança, em graus, na ponta. */
  onda: number;
  /** O atraso na volta (0 a 1): é ele que faz a onda passar de um tentáculo para o outro. */
  atraso: number;
};

export type QuadrosDoTentaculo = { contorno: string[]; ventosas: string[] };

export const QUADROS = 10;
/** Em quantos pedaços a linha é somada: a conta fina não pesa na página, o desenho só usa alguns desses pontos. */
const FINO = 90;
/** Os pontos que viram contorno, mais juntos perto da ponta, onde a curva é fechada. */
const PASSOS = 13;
const NO_CONTORNO = Array.from({ length: PASSOS + 1 }, (_, i) => Math.round(FINO * (1 - Math.pow(1 - i / PASSOS, 1.5))));
/** Onde ficam as ventosas (0 = base, 1 = ponta): vão se juntando à medida que o tentáculo afina. */
const VENTOSAS = [0.24, 0.43, 0.59, 0.73];
const RAD = Math.PI / 180;

/**
 * Cinco tentáculos, para os carregamentos de tela e de lista. As bases ficam à mesma distância umas das outras, os dois lados são espelhados, e o do meio
 * se inclina para o lado contrário do gancho: assim a folga entre vizinhos é parecida em todo o conjunto, em qualquer momento da volta.
 */
export const TENTACULOS: Tentaculo[] = [
  { x: 19, y: 86, rumo: 0, comprimento: 54, corpo: 4.8, enrola: -300, onda: 12, atraso: 0 },
  { x: 39.5, y: 86, rumo: 0, comprimento: 86, corpo: 5.3, enrola: -320, onda: 11, atraso: 0.07 },
  { x: 60.8, y: 86, rumo: -8, comprimento: 106, corpo: 5.6, enrola: 320, onda: 10, atraso: 0.14 },
  { x: 80.5, y: 86, rumo: 0, comprimento: 86, corpo: 5.3, enrola: 320, onda: 11, atraso: 0.21 },
  { x: 101, y: 86, rumo: 0, comprimento: 54, corpo: 4.8, enrola: 300, onda: 12, atraso: 0.28 },
];

/** Três, mais grossos e menos enrolados, para caber num botão ou numa linha de tabela (20 a 30 px). */
export const TENTACULOS_PEQUENOS: Tentaculo[] = [
  { x: 28, y: 86, rumo: 0, comprimento: 78, corpo: 8.5, enrola: -230, onda: 16, atraso: 0 },
  { x: 61, y: 86, rumo: -10, comprimento: 96, corpo: 9, enrola: 230, onda: 15, atraso: 0.12 },
  { x: 92, y: 86, rumo: 0, comprimento: 78, corpo: 8.5, enrola: 230, onda: 16, atraso: 0.24 },
];

type Ponto = { x: number; y: number };
const n = (v: number) => String(Math.round(v * 10) / 10);
/** Duas casas nas ventosas: com uma só, o círculo miúdo fica torto. */
const f = (v: number) => String(Math.round(v * 100) / 100);
const par = (p: Ponto) => `${n(p.x)} ${n(p.y)}`;

/** A linha do meio num instante da volta (0 a 1), com o rumo e a meia largura em cada ponto. */
export function espinha(t: Tentaculo, instante: number) {
  const pontos: (Ponto & { rumo: number; largura: number })[] = [];
  let x = t.x, y = t.y;
  const volta = 2 * Math.PI * (instante - t.atraso);
  for (let i = 0; i <= FINO; i++) {
    const s = i / FINO;
    // A ponta enrola em gancho, abrindo e fechando um pouco; a onda cresce com a distância da base e chega à ponta mais tarde.
    const enrolado = t.enrola * Math.pow(s, 4.6) * (1 + 0.2 * Math.sin(volta - 3.6));
    const balanco = t.onda * Math.min(1, s * 2.2) * Math.sin(volta - 5 * s);
    const rumo = (t.rumo + enrolado + balanco) * RAD;
    pontos.push({ x, y, rumo, largura: t.corpo * (0.3 + 0.7 * Math.pow(1 - s, 0.9)) });
    x += Math.sin(rumo) * (t.comprimento / FINO);
    y -= Math.cos(rumo) * (t.comprimento / FINO);
  }
  return pontos;
}

/** Uma curva que passa macia pelos pontos (cada ponto puxa a curva; ela passa pelos meios). */
const curva = (pontos: Ponto[]) =>
  pontos.slice(1, -1).map((p, i) => { const q = pontos[i + 2]; const fim = i === pontos.length - 3 ? q : { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }; return `Q${par(p)} ${par(fim)}`; }).join("");

/** Uma ventosa: um pontinho liso, do tamanho que o corpo permite naquele ponto (minimalista, a pedido do Luan em 23/12/2026). */
function ventosa(p: Ponto & { rumo: number; largura: number }, dentro: number): string {
  const raio = 0.3 * p.largura, x = p.x + dentro * 0.36 * p.largura * Math.cos(p.rumo), y = p.y + dentro * 0.36 * p.largura * Math.sin(p.rumo);
  const arco = `A${f(raio)} ${f(raio)} 0 1 1 `;
  return `M${f(x - raio)} ${f(y)}${arco}${f(x + raio)} ${f(y)}${arco}${f(x - raio)} ${f(y)}Z`;
}

export function quadrosDoTentaculo(t: Tentaculo): QuadrosDoTentaculo {
  const contorno: string[] = [], ventosas: string[] = [];
  // As ventosas ficam do lado de dentro do enrolado.
  const dentro = Math.sign(t.enrola) || 1;
  for (let q = 0; q <= QUADROS; q++) {
    const linha = espinha(t, (q % QUADROS) / QUADROS);
    const lado = (sinal: number) => NO_CONTORNO.map(i => linha[i]).map(p => ({ x: p.x + sinal * p.largura * Math.cos(p.rumo), y: p.y + sinal * p.largura * Math.sin(p.rumo) }));
    const esquerda = lado(-1), direita = lado(1).reverse();
    const raio = n(linha[FINO].largura);
    contorno.push(`M${par(esquerda[0])}${curva(esquerda)}A${raio} ${raio} 0 0 1 ${par(direita[0])}${curva(direita)}Z`);
    ventosas.push(VENTOSAS.map(s => ventosa(linha[Math.round(s * FINO)], dentro)).join(""));
  }
  return { contorno, ventosas };
}
