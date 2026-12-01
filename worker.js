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
  "suaessenciaterapia.com.br": "/priscila-lopes",
};

// Pausa de site por inadimplência: a chave SITE_STATUS["<dominio>"] no KV
// controla isso. Sem chave = site ativo normalmente (não precisa cadastrar
// cada domínio, só quem for pausado). Pra pausar/reativar um cliente, não
// precisa de deploy — só escrever/apagar a chave no KV (painel Cloudflare
// ou `wrangler kv key put/delete --binding=SITE_STATUS <dominio> ...`).
function paginaSuspensa(nome) {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Site indisponível</title>
<style>
  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;
    background:#1a1a1a;color:#f5f5f5;font-family:system-ui,-apple-system,sans-serif;text-align:center;padding:24px;}
  div{max-width:420px;}
  h1{font-size:20px;margin:0 0 12px;}
  p{font-size:15px;color:#bbb;line-height:1.5;margin:0 0 20px;}
  a{display:inline-block;background:#25d366;color:#111;text-decoration:none;font-weight:600;
    padding:12px 22px;border-radius:999px;font-size:14px;}
</style></head><body>
<div>
  <h1>Site temporariamente indisponível</h1>
  <p>${nome ? `O site de ${nome}` : "Este site"} está temporariamente fora do ar. Fale com a Criativamente Digital para regularizar.</p>
  <a href="https://wa.me/5511920920884" target="_blank" rel="noopener">Falar no WhatsApp</a>
</div>
</body></html>`;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const host = url.hostname.replace(/^www\./, "");

    const statusRaw = await env.SITE_STATUS.get(host);
    if (statusRaw) {
      let status;
      try {
        status = JSON.parse(statusRaw);
      } catch {
        status = { suspenso: true };
      }
      if (status.suspenso) {
        return new Response(paginaSuspensa(status.nome), {
          status: 503,
          headers: { "content-type": "text/html; charset=utf-8" },
        });
      }
    }

    const folder = DOMAIN_TO_FOLDER[host];
    if (folder && !url.pathname.startsWith(folder)) {
      url.pathname = folder + url.pathname;
      request = new Request(url.toString(), request);
    }

    return env.ASSETS.fetch(request);
  },
};
