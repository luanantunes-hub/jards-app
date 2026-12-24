import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// Liga a biblioteca de idiomas (next-intl) ao pedido: i18n/request.ts diz qual idioma e quais textos servem cada tela.
const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

const isDevelopment = process.env.NODE_ENV !== "production";

const construirContentSecurityPolicy = (frameAncestors: string) => [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDevelopment ? " 'unsafe-eval'" : ""} https://js.stripe.com https://*.js.stripe.com https://checkout.stripe.com https://cdn.tailwindcss.com https://www.googletagmanager.com https://www.googleadservices.com https://googleads.g.doubleclick.net https://www.google.com`,
  "script-src-attr 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net",
  "font-src 'self' data: https://fonts.gstatic.com https://cdn.jsdelivr.net",
  "img-src 'self' data: blob: https:",
  `connect-src 'self' https://*.supabase.co wss://*.supabase.co https://api.stripe.com https://checkout.stripe.com https://www.googletagmanager.com https://*.google-analytics.com https://analytics.google.com https://*.analytics.google.com https://pagead2.googlesyndication.com https://www.google.com https://google.com https://www.google.com.br https://*.doubleclick.net https://www.googleadservices.com${isDevelopment ? " http://localhost:* ws://localhost:*" : ""}`,
  "media-src 'self' data: blob: https:",
  "worker-src 'self' blob:",
  // O site da loja (blocos de vídeo e de mapa) abre o player do YouTube (sem cookies de rastreio), o do Vimeo e o mapa do Google em quadros. 'self': o painel abre a prévia do site
  // (/previa-site/..., da mesma origem) num quadro ao lado do editor; sem ele o navegador bloqueava o quadro e a prévia ficava em branco (as outras páginas seguem sem poder ser abertas em quadro por X-Frame-Options).
  // O pagamento do Pro abre o checkout da Stripe dentro do Jards (Meu plano): por isso *.js.stripe.com e checkout.stripe.com aqui, no script e no connect.
  "frame-src 'self' https://js.stripe.com https://*.js.stripe.com https://hooks.stripe.com https://checkout.stripe.com https://td.doubleclick.net https://www.googletagmanager.com https://www.youtube-nocookie.com https://player.vimeo.com https://www.google.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  `frame-ancestors ${frameAncestors}`,
  ...(isDevelopment ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const contentSecurityPolicy = construirContentSecurityPolicy("'none'");
// A programação para embutir (/embed/...) é a única página que outro site pode abrir num iframe: só mostra dados públicos.
const contentSecurityPolicyParaEmbutir = construirContentSecurityPolicy("*");
// A prévia do site (/previa-site/...) só pode ser aberta dentro do próprio painel do Jards (a prévia ao lado do editor): mesma origem e mais ninguém.
const contentSecurityPolicyDaPrevia = construirContentSecurityPolicy("'self'");

const cabecalhosComuns = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  // Só a origem, também entre páginas do próprio site: caminhos internos
  // (/p/<slug>, /login?next=…) não vazam como referrer para scripts de terceiros.
  { key: "Referrer-Policy", value: "strict-origin" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), clipboard-write=(self)" },
  ...(isDevelopment
    ? []
    : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]),
];

const nextConfig: NextConfig = {
  async headers() {
    return [
      // Tudo, menos /embed/ e /previa-site/: não pode ser aberto dentro de outro site e não usa a câmera (só a Ticketeria e a porta, abaixo).
      { source: "/((?!embed/|previa-site/).*)", headers: [...cabecalhosComuns, { key: "X-Frame-Options", value: "DENY" }] },
      // A prévia do site abre dentro do painel (a prévia ao lado do editor de páginas), e só nele: SAMEORIGIN e frame-ancestors 'self'.
      { source: "/previa-site/:path*", headers: [{ key: "Content-Security-Policy", value: contentSecurityPolicyDaPrevia }, ...cabecalhosComuns.filter(cabecalho => cabecalho.key !== "Content-Security-Policy"), { key: "X-Frame-Options", value: "SAMEORIGIN" }] },
      { source: "/embed/:path*", headers: [{ key: "Content-Security-Policy", value: contentSecurityPolicyParaEmbutir }, ...cabecalhosComuns.filter(cabecalho => cabecalho.key !== "Content-Security-Policy")] },
      // Depois da regra geral, porque a última vence: a câmera (ler o ingresso) e o microfone (ditar no chat) na Ticketeria, e a câmera na porta
      // da equipe. O navegador ainda pede a permissão da pessoa. Quem vem de outro módulo: components/ticketeria/PermissoesDoAparelho.tsx.
      { source: "/ingressos/:path*", headers: [{ key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(), clipboard-write=(self)" }] },
      { source: "/porta/:path*", headers: [{ key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), clipboard-write=(self)" }] },
    ];
  },
  // O blog virou "Publicações" (/publicacoes): as páginas antigas redirecionam
  // de vez. Arquivos em /blog/... (capas, imagens e fontes em public/blog)
  // continuam servidos ali, por isso o slug redirecionado não tem ponto nem barra.
  async redirects() {
    return [
      { source: "/blog", destination: "/publicacoes", permanent: true },
      { source: "/blog/:slug([^./]+)", destination: "/publicacoes/:slug", permanent: true },
      // Os avisos de upgrade (comparativo, contatos, conexão com Claude/ChatGPT) mandam para
      // /meu-plano?acao=assinar: quem chega assim vai direto ao checkout do Pro.
      {
        source: "/meu-plano",
        has: [{ type: "query", key: "acao", value: "assinar" }],
        destination: "/meu-plano/assinar",
        permanent: false,
      },
    ];
  },
};

export default withNextIntl(nextConfig);
