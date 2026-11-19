// Roteamento por domínio: permite que domínios próprios de clientes
// (registrados fora do criativamentedigital.com.br) sirvam o conteúdo
// de uma subpasta deste mesmo projeto, sem precisar de um projeto/deploy
// separado para cada cliente.
//
// Pré-requisito: o domínio precisa ser adicionado como "Custom domain"
// deste Worker no painel do Cloudflare. Isso é um passo manual no
// dashboard — este arquivo só cuida do roteamento.
//
// Antes rodava como Cloudflare Pages Function (functions/_middleware.js);
// migrado pra cá porque o deploy via Workers Builds não suporta o
// formato de Pages Functions.
const DOMAIN_TO_FOLDER = {
  "kassandrastefanye.com.br": "/kassandra",
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const host = url.hostname.replace(/^www\./, "");
    const folder = DOMAIN_TO_FOLDER[host];

    if (folder && !url.pathname.startsWith(folder)) {
      url.pathname = folder + url.pathname;
      request = new Request(url.toString(), request);
    }

    return env.ASSETS.fetch(request);
  },
};
