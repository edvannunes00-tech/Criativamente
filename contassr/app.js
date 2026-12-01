(function(){
  "use strict";
  const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
  const CHAVE_CONFIG = "contassr_config_v1";
  const FUNCAO_EMAIL_URL = "https://wdhioclskicixdhkolce.supabase.co/functions/v1/contassr-enviar-recibo";
  const MOEDAS = [
    { codigo:"BRL", label:"BRL — Real brasileiro" },
    { codigo:"USD", label:"USD — Dólar americano" },
    { codigo:"EUR", label:"EUR — Euro" },
    { codigo:"GBP", label:"GBP — Libra esterlina" },
    { codigo:"ARS", label:"ARS — Peso argentino" },
    { codigo:"MXN", label:"MXN — Peso mexicano" },
    { codigo:"CLP", label:"CLP — Peso chileno" },
    { codigo:"COP", label:"COP — Peso colombiano" },
    { codigo:"CAD", label:"CAD — Dólar canadense" },
    { codigo:"AUD", label:"AUD — Dólar australiano" },
    { codigo:"JPY", label:"JPY — Iene japonês" },
    { codigo:"CHF", label:"CHF — Franco suíço" },
  ];
  // Pedido do dono: deixar só 2 estilos (Elegante e Manuscrita).
  const FONTES_ASSINATURA = [
    { id:"vibes", label:"Elegante", fonte:"'Great Vibes', cursive" },
    { id:"manuscrita", label:"Manuscrita", fonte:"'Caveat', cursive" },
  ];

  function uid(){ return Math.random().toString(36).slice(2) + Date.now().toString(36); }
  function escapeHtml(v){ return String(v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"); }
  function formatarMoeda(valorNumerico, codigoMoeda){
    try { return new Intl.NumberFormat("pt-BR", { style:"currency", currency: codigoMoeda }).format(valorNumerico); }
    catch { return valorNumerico.toFixed(2) + " " + codigoMoeda; }
  }
  function numeroDoCampo(v){
    if (v === null || v === undefined || v === "") return 0;
    const n = Number(String(v).replace(",", "."));
    return isNaN(n) ? 0 : n;
  }

  // ---------- Configurações (localStorage, só neste aparelho) ----------
  function lerConfig(){
    try { return JSON.parse(localStorage.getItem(CHAVE_CONFIG)) || {}; }
    catch { return {}; }
  }
  function salvarConfig(cfg){
    try { localStorage.setItem(CHAVE_CONFIG, JSON.stringify(cfg)); } catch { /* localStorage indisponível (modo privado) - segue sem salvar */ }
  }

  function preencherSelectMoeda(select, selecionada){
    select.innerHTML = MOEDAS.map((m) => `<option value="${m.codigo}" ${m.codigo === selecionada ? "selected" : ""}>${m.label}</option>`).join("");
  }

  function abrirConfig(){
    const cfg = lerConfig();
    document.getElementById("cfg-nome-servo").value = cfg.nomeServoContas || "";
    document.getElementById("cfg-email-servo").value = cfg.emailServoContas || "";
    document.getElementById("cfg-email-secretario").value = cfg.emailSecretario || "";
    document.getElementById("cfg-lembrar-emails").checked = !!cfg.lembrarEmailConferente;
    preencherSelectMoeda(document.getElementById("cfg-moeda-padrao"), cfg.moedaPadrao || "BRL");
    document.getElementById("overlay-config").classList.remove("hidden");
  }
  function fecharConfig(){ document.getElementById("overlay-config").classList.add("hidden"); }

  document.getElementById("btn-config").addEventListener("click", abrirConfig);
  document.getElementById("fechar-config").addEventListener("click", fecharConfig);
  // Pedido do dono: botão dedicado pra apagar o e-mail PADRÃO do servo de
  // contas (permanente, pros próximos recibos) - diferente de só limpar o
  // campo no formulário de um recibo específico (isso continua possível e
  // não afeta o padrão salvo aqui).
  document.getElementById("btn-limpar-nome-servo").addEventListener("click", () => {
    document.getElementById("cfg-nome-servo").value = "";
    const cfg = lerConfig();
    delete cfg.nomeServoContas;
    salvarConfig(cfg);
    mostrarToast("Nome padrão do servo de contas apagado.");
  });
  document.getElementById("btn-limpar-email-servo").addEventListener("click", () => {
    document.getElementById("cfg-email-servo").value = "";
    const cfg = lerConfig();
    delete cfg.emailServoContas;
    salvarConfig(cfg);
    mostrarToast("E-mail padrão do servo de contas apagado.");
  });
  document.getElementById("btn-limpar-email-secretario").addEventListener("click", () => {
    document.getElementById("cfg-email-secretario").value = "";
    const cfg = lerConfig();
    delete cfg.emailSecretario;
    salvarConfig(cfg);
    mostrarToast("E-mail padrão do secretário apagado.");
  });
  document.getElementById("btn-salvar-config").addEventListener("click", () => {
    const cfg = lerConfig();
    // Pedido do dono: servo de contas E secretário são os 2 e-mails fixos do
    // aparelho (sempre lembrados) - o conferente muda mais, por isso continua
    // opcional via checkbox.
    cfg.nomeServoContas = document.getElementById("cfg-nome-servo").value.trim();
    cfg.emailServoContas = document.getElementById("cfg-email-servo").value.trim();
    cfg.emailSecretario = document.getElementById("cfg-email-secretario").value.trim();
    cfg.lembrarEmailConferente = document.getElementById("cfg-lembrar-emails").checked;
    cfg.moedaPadrao = document.getElementById("cfg-moeda-padrao").value;
    if (!cfg.lembrarEmailConferente) delete cfg.emailConferenteLembrado;
    salvarConfig(cfg);
    fecharConfig();
    // Servo de contas/secretário podem ter mudado - atualiza o texto do botão
    // de finalizar (só se já tem um recibo em andamento).
    if (estado) atualizarBotaoFinalizar();
  });
  document.getElementById("btn-limpar-config").addEventListener("click", () => {
    if (!confirm("Apagar todas as preferências salvas neste aparelho?")) return;
    try { localStorage.removeItem(CHAVE_CONFIG); } catch { /* ignora */ }
    fecharConfig();
  });

  // ---------- Estado do recibo em preenchimento ----------
  let estado = null;

  function categoriasPadrao(){
    return [
      { id: uid(), label: "Donativos — Obra Mundial", valor: "", fixa: true },
      { id: uid(), label: "Donativos — Despesas da congregação local", valor: "", fixa: true },
    ];
  }
  function novoEstado(){
    const cfg = lerConfig();
    return {
      moeda: cfg.moedaPadrao || "BRL",
      recebidoDe: "",
      categorias: categoriasPadrao(),
      responsavel: { nome: cfg.nomeServoContas || "", assinatura: null },
      conferente: { nome: "", assinatura: null },
      emailResponsavel: cfg.emailServoContas || "",
      emailConferente: cfg.lembrarEmailConferente ? (cfg.emailConferenteLembrado || "") : "",
    };
  }

  function mostrarTela(id){
    ["tela-inicio", "tela-formulario", "tela-conclusao"].forEach((t) => document.getElementById(t).classList.toggle("hidden", t !== id));
    window.scrollTo(0, 0);
  }

  document.getElementById("btn-novo-recibo").addEventListener("click", () => {
    estado = novoEstado();
    renderFormulario();
    mostrarTela("tela-formulario");
  });
  document.getElementById("btn-cancelar-formulario").addEventListener("click", () => {
    if (!confirm("Cancelar este recibo? Os dados preenchidos serão perdidos.")) return;
    mostrarTela("tela-inicio");
  });
  document.getElementById("btn-novo-apos").addEventListener("click", () => {
    estado = novoEstado();
    renderFormulario();
    mostrarTela("tela-formulario");
  });

  // ---------- Formulário ----------
  function renderFormulario(){
    preencherSelectMoeda(document.getElementById("campo-moeda"), estado.moeda);
    document.getElementById("campo-recebido-de").value = estado.recebidoDe;
    document.getElementById("email-responsavel").value = estado.emailResponsavel;
    document.getElementById("email-conferente").value = estado.emailConferente;
    renderCategorias();
    renderBlocoPessoa("responsavel", "Servo de contas");
    renderBlocoPessoa("conferente", "Conferente");
    atualizarTotal();
    atualizarBotaoFinalizar();
  }

  document.getElementById("campo-moeda").addEventListener("change", (e) => { estado.moeda = e.target.value; atualizarTotal(); });
  document.getElementById("campo-recebido-de").addEventListener("input", (e) => { estado.recebidoDe = e.target.value; });
  document.getElementById("email-responsavel").addEventListener("input", (e) => { estado.emailResponsavel = e.target.value; atualizarBotaoFinalizar(); });
  document.getElementById("email-conferente").addEventListener("input", (e) => { estado.emailConferente = e.target.value; atualizarBotaoFinalizar(); });

  function renderCategorias(){
    const el = document.getElementById("lista-categorias");
    el.innerHTML = estado.categorias.map((c) => `
      <div class="campo-valor" data-cat="${c.id}">
        ${c.fixa
          ? `<span class="rotulo-cat">${escapeHtml(c.label)}</span>`
          : `<input type="text" class="cat-descricao-inline rotulo-cat" data-campo="label" value="${escapeHtml(c.label)}" placeholder="Nome da categoria" style="margin:0;padding:8px 10px;">`}
        <input type="number" inputmode="decimal" step="0.01" data-campo="valor" data-valor value="${escapeHtml(c.valor)}" placeholder="0,00">
        ${c.fixa ? "" : `<button type="button" class="remover-cat" data-remover="${c.id}" aria-label="Remover categoria">×</button>`}
      </div>`).join("");
    el.querySelectorAll("input[data-campo]").forEach((input) => {
      input.addEventListener("input", (e) => {
        const catId = e.target.closest("[data-cat]").dataset.cat;
        const campo = e.target.dataset.campo;
        const cat = estado.categorias.find((c) => c.id === catId);
        if (!cat) return;
        cat[campo] = e.target.value;
        if (campo === "valor") atualizarTotal();
      });
    });
    el.querySelectorAll("[data-remover]").forEach((btn) => {
      btn.addEventListener("click", () => {
        estado.categorias = estado.categorias.filter((c) => c.id !== btn.dataset.remover);
        renderCategorias();
        atualizarTotal();
      });
    });
  }
  document.getElementById("btn-add-categoria").addEventListener("click", () => {
    estado.categorias.push({ id: uid(), label: "", valor: "", fixa: false });
    renderCategorias();
  });
  function atualizarTotal(){
    const total = estado.categorias.reduce((s, c) => s + numeroDoCampo(c.valor), 0);
    document.getElementById("total-valor").textContent = formatarMoeda(total, estado.moeda);
  }

  function renderBlocoPessoa(chave, titulo){
    const dados = estado[chave];
    const el = document.getElementById(chave === "responsavel" ? "bloco-responsavel" : "bloco-conferente");
    const pronto = !!(dados.nome.trim() && dados.assinatura);
    el.className = "bloco-pessoa" + (pronto ? " ok" : "");
    el.innerHTML = `
      <div class="bloco-pessoa-topo"><h3>${titulo}</h3>${pronto ? '<span class="selo-ok">✓ pronto</span>' : ""}</div>
      <label>Nome completo</label>
      <input type="text" data-campo="nome" value="${escapeHtml(dados.nome)}" placeholder="Nome completo">
      <button type="button" class="btn btn-secundario" data-assinar style="${dados.nome.trim() ? "" : "opacity:.45;pointer-events:none;"}">${dados.assinatura ? "Alterar assinatura" : "Assinar"}</button>
      ${dados.assinatura ? `<div class="prev-assinatura"><img src="${dados.assinatura.dataUrl}" alt="Assinatura"><span class="legenda">${dados.assinatura.tipo === "gerada" ? "Assinatura gerada a partir do nome" : "Assinatura manuscrita"}</span></div>` : ""}
    `;
    el.querySelector('input[data-campo="nome"]').addEventListener("input", (e) => {
      dados.nome = e.target.value;
      const botaoAssinar = el.querySelector("[data-assinar]");
      botaoAssinar.style.pointerEvents = dados.nome.trim() ? "" : "none";
      botaoAssinar.style.opacity = dados.nome.trim() ? "" : ".45";
      atualizarBotaoFinalizar();
    });
    el.querySelector("[data-assinar]").addEventListener("click", () => {
      if (!dados.nome.trim()) return;
      abrirAssinatura(chave, titulo);
    });
  }
  function atualizarBotaoFinalizar(){
    const pronto = !!(estado.responsavel.nome.trim() && estado.responsavel.assinatura && estado.conferente.nome.trim() && estado.conferente.assinatura);
    const btn = document.getElementById("btn-finalizar");
    btn.disabled = !pronto;
    // Pedido do dono: se já tem e-mail configurado (responsável, conferente,
    // servo de contas ou secretário), o botão já avisa que vai enviar também.
    btn.textContent = destinatariosConfigurados().length > 0 ? "Finalizar e enviar e-mail" : "Finalizar recibo";
  }

  // ---------- Assinatura (tela cheia) ----------
  let assinaturaContexto = null; // "responsavel" | "conferente"
  let desenhoCtx = null, desenhando = false, desenhoVazio = true;

  function abrirAssinatura(chave, titulo){
    // Fecha o teclado do campo "Nome completo" antes de abrir a tela cheia de
    // assinatura - no celular, se o teclado continuar aberto, a altura real
    // visível fica menor que a tela cheia calculada (100vh), e o botão
    // "Confirmar" do rodapé pode ficar escondido atrás do teclado até ele
    // fechar sozinho.
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    assinaturaContexto = chave;
    document.getElementById("assinatura-titulo").textContent = "Assinatura — " + titulo;
    document.getElementById("overlay-assinatura").classList.remove("hidden");
    renderEscolhaModoAssinatura();
  }
  function fecharAssinatura(){
    document.getElementById("overlay-assinatura").classList.add("hidden");
    assinaturaContexto = null;
  }
  document.getElementById("fechar-assinatura").addEventListener("click", fecharAssinatura);

  // Pedido do dono: "quando assinarem, precisa aparecer alguma validação pra saber" -
  // confirmação visual rápida (toast) assim que a assinatura é salva, além do selo
  // "✓ pronto" que já aparece no bloco depois.
  let toastTimeout = null;
  function mostrarToast(msg){
    let el = document.getElementById("toast-confirmacao");
    if (!el) {
      el = document.createElement("div");
      el.id = "toast-confirmacao";
      el.style.cssText = "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#1E7A3C;color:#fff;padding:12px 20px;border-radius:999px;font-size:14px;font-weight:600;box-shadow:0 4px 14px rgba(0,0,0,.2);z-index:999;opacity:0;transition:opacity .2s;";
      document.body.appendChild(el);
    }
    el.textContent = "✓ " + msg;
    el.style.opacity = "1";
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => { el.style.opacity = "0"; }, 2200);
  }

  function renderEscolhaModoAssinatura(){
    document.getElementById("assinatura-corpo").innerHTML = `
      <div class="modo-escolha">
        <button type="button" class="btn btn-primario" id="btn-modo-manual">Assinar manualmente</button>
        <button type="button" class="btn btn-secundario" id="btn-modo-gerada">Gerar a partir do nome</button>
      </div>`;
    document.getElementById("assinatura-rodape").innerHTML = "";
    document.getElementById("btn-modo-manual").addEventListener("click", renderAssinaturaManual);
    document.getElementById("btn-modo-gerada").addEventListener("click", renderAssinaturaGerada);
  }

  function renderAssinaturaManual(){
    document.getElementById("assinatura-corpo").innerHTML = `
      <div class="assinatura-quadro">
        <p class="assinatura-dica">Assine com o dedo bem rente à linha tracejada — é assim que vai sair no recibo.</p>
        <div class="assinatura-quadro-canvas">
          <canvas id="canvas-assinatura"></canvas>
          <div class="assinatura-linha-guia"></div>
        </div>
      </div>`;
    document.getElementById("assinatura-rodape").innerHTML = `
      <button type="button" class="btn btn-secundario" id="btn-limpar-assinatura">Limpar</button>
      <button type="button" class="btn btn-primario" id="btn-confirmar-assinatura">Confirmar</button>`;
    const canvas = document.getElementById("canvas-assinatura");
    // Pedido do dono: delimitar bem onde a assinatura fica, pra não sair longe
    // da linha no recibo final - área com proporção fixa (3:1, igual à caixa de
    // assinatura do recibo) + uma linha-guia (elemento HTML à parte, nunca vai
    // pro PNG exportado - só o <canvas> em si é exportado). Funciona igual
    // girando o celular (retrato/paisagem), já que a proporção é sempre a
    // mesma, só o tamanho em tela muda.
    const ajustarTamanho = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      desenhoCtx = canvas.getContext("2d");
      desenhoCtx.scale(dpr, dpr);
      desenhoCtx.lineCap = "round"; desenhoCtx.lineJoin = "round";
      desenhoCtx.lineWidth = 2.4; desenhoCtx.strokeStyle = "#111";
    };
    ajustarTamanho();
    desenhoVazio = true;
    let ultimoX = 0, ultimoY = 0;
    canvas.addEventListener("pointerdown", (e) => {
      desenhando = true; desenhoVazio = false;
      const r = canvas.getBoundingClientRect();
      ultimoX = e.clientX - r.left; ultimoY = e.clientY - r.top;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!desenhando) return;
      const r = canvas.getBoundingClientRect();
      // Pedido do dono: "a assinatura desenhada tá ficando falhada" - em telas
      // touch, pointermove às vezes chega mais devagar que o dedo se move, e
      // ligar só os pontos recebidos deixa a linha com cantos/falhas em traços
      // rápidos. getCoalescedEvents() devolve também os pontos intermediários
      // que o navegador já captou mas ainda não tinha entregue - desenha por
      // todos eles, não só pelo último, pra sair uma linha contínua de verdade.
      const eventos = (typeof e.getCoalescedEvents === "function" && e.getCoalescedEvents().length) ? e.getCoalescedEvents() : [e];
      eventos.forEach((ev) => {
        const x = ev.clientX - r.left, y = ev.clientY - r.top;
        desenhoCtx.beginPath(); desenhoCtx.moveTo(ultimoX, ultimoY); desenhoCtx.lineTo(x, y); desenhoCtx.stroke();
        ultimoX = x; ultimoY = y;
      });
    });
    const parar = () => { desenhando = false; };
    canvas.addEventListener("pointerup", parar);
    canvas.addEventListener("pointercancel", parar);
    window.addEventListener("orientationchange", () => setTimeout(ajustarTamanho, 200), { once: true });

    document.getElementById("btn-limpar-assinatura").addEventListener("click", () => {
      desenhoCtx.clearRect(0, 0, canvas.width, canvas.height);
      desenharGuia();
      desenhoVazio = true;
    });
    document.getElementById("btn-confirmar-assinatura").addEventListener("click", () => {
      if (desenhoVazio) { alert("Desenhe a assinatura antes de confirmar."); return; }
      const chave = assinaturaContexto; // capturado antes de fecharAssinatura() zerar a variável
      estado[chave].assinatura = { tipo: "manual", dataUrl: canvas.toDataURL("image/png") };
      fecharAssinatura();
      renderBlocoPessoa(chave, chave === "responsavel" ? "Servo de contas" : "Conferente");
      atualizarBotaoFinalizar();
      mostrarToast("Assinatura de " + estado[chave].nome + " salva.");
    });
  }

  function renderAssinaturaGerada(){
    const nome = estado[assinaturaContexto].nome.trim();
    let escolhida = FONTES_ASSINATURA[0].id;
    const render = () => {
      document.getElementById("assinatura-corpo").innerHTML = `
        <p style="color:var(--cinza-texto);font-size:13.5px;margin:0 0 14px;">Escolha o estilo da assinatura gerada a partir do nome informado:</p>
        <div class="opcoes-fonte">
          ${FONTES_ASSINATURA.map((f) => `<div class="opcao-fonte${f.id === escolhida ? " selecionada" : ""}" data-fonte="${f.id}"><div class="amostra" style="font-family:${f.fonte};">${escapeHtml(nome)}</div><div style="font-size:11.5px;color:var(--cinza-texto);margin-top:6px;">${f.label}</div></div>`).join("")}
        </div>`;
      document.getElementById("assinatura-corpo").querySelectorAll("[data-fonte]").forEach((el) => {
        el.addEventListener("click", () => { escolhida = el.dataset.fonte; render(); });
      });
    };
    render();
    document.getElementById("assinatura-rodape").innerHTML = `<button type="button" class="btn btn-primario" id="btn-confirmar-gerada" style="width:100%;">Confirmar</button>`;
    document.getElementById("btn-confirmar-gerada").addEventListener("click", () => {
      const fonteObj = FONTES_ASSINATURA.find((f) => f.id === escolhida);
      // Bug corrigido: o canvas antigo era 700x220 fixo pra uma fonte de 64px,
      // sobrando muito espaço vazio em volta do texto - como o recibo final
      // escala a assinatura pela ALTURA (alvoH), aquele vazio fazia a assinatura
      // sair minúscula. Agora a tela é ajustada bem perto do tamanho real do
      // texto (medido com measureText), então a altura do PNG já é quase só
      // a assinatura em si.
      const medicao = document.createElement("canvas").getContext("2d");
      const tamanhoFonte = 70;
      medicao.font = `${tamanhoFonte}px ${fonteObj.fonte}`;
      const largura = Math.max(320, Math.min(900, Math.ceil(medicao.measureText(nome).width) + 90));
      const c = document.createElement("canvas");
      c.width = largura; c.height = 130;
      const ctx = c.getContext("2d");
      // Fundo transparente (sem fillRect branco) - evita cobrir qualquer coisa
      // desenhada por baixo no recibo final se as duas imagens ficarem próximas.
      ctx.fillStyle = "#111";
      ctx.font = `${tamanhoFonte}px ${fonteObj.fonte}`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(nome, c.width / 2, c.height / 2);
      const chave = assinaturaContexto; // capturado antes de fecharAssinatura() zerar a variável
      estado[chave].assinatura = { tipo: "gerada", dataUrl: c.toDataURL("image/png") };
      fecharAssinatura();
      renderBlocoPessoa(chave, chave === "responsavel" ? "Servo de contas" : "Conferente");
      atualizarBotaoFinalizar();
      mostrarToast("Assinatura de " + estado[chave].nome + " salva.");
    });
  }

  // ---------- Finalizar: gera o PNG do recibo ----------
  let pngAtualDataUrl = null, pngAtualNomeArquivo = "recibo.png", dataHoraAtual = "", dataSomente = "", horaSomente = "";

  function carregarImagem(src){
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  // Layout fiel ao formulário original (S-24-T, foto de referência mandada pelo
  // dono em 30/11): título centralizado, "Recebido de" e "Data" na mesma linha
  // do topo, categorias com rótulo à esquerda e valor à direita, TOTAL, as 2
  // linhas de assinatura com a legenda exata do formulário entre parênteses, e
  // o rodapé com o texto real (duas vias / servo de contas / secretário).
  async function desenharRecibo(){
    // Pedido do dono: tamanho físico fiel ao formulário real (aprox. 13,5 x 8cm,
    // proporção ~1,69:1) - resolução de impressão (1600x950px) em vez do tamanho
    // "solto" de antes. Só cresce além disso se o usuário adicionar mais de 2
    // categorias extras além das 2 fixas (caso raro - o formulário original só
    // tem 2 linhas em branco a mais).
    const W = 1600, H_BASE = 950;
    const LINHA_CAT = 50;
    const extras = Math.max(0, estado.categorias.length - 4);
    const H = H_BASE + extras * LINHA_CAT;
    const canvas = document.createElement("canvas");
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#FFFFFF"; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "#CFCFCF"; ctx.lineWidth = 2;
    ctx.strokeRect(20, 20, W - 40, H - 40);

    const ESQ = 90, DIR = W - 90;
    let y = 100;
    ctx.fillStyle = "#222222";
    ctx.textAlign = "center";
    ctx.font = "700 42px Inter, Arial, sans-serif";
    ctx.fillText("RECIBO", W / 2, y);
    y += 70;

    // "Recebido de" (esquerda) e "Data" (direita) na mesma linha, igual ao original.
    ctx.textAlign = "left";
    ctx.fillStyle = "#222222";
    ctx.font = "700 25px Inter, Arial, sans-serif";
    ctx.fillText("Recebido de:", ESQ, y);
    ctx.font = "25px Inter, Arial, sans-serif";
    ctx.fillText(estado.recebidoDe || "—", ESQ, y + 30);

    ctx.textAlign = "right";
    ctx.font = "700 25px Inter, Arial, sans-serif";
    ctx.fillText("Data:", DIR - 180, y);
    ctx.font = "25px Inter, Arial, sans-serif";
    ctx.fillText(dataSomente || "—", DIR, y);
    ctx.font = "11.5px Inter, Arial, sans-serif"; ctx.fillStyle = "#9A9A9A";
    ctx.fillText(horaSomente ? horaSomente + " (horário de Brasília)" : "", DIR, y + 20);
    ctx.textAlign = "left"; ctx.fillStyle = "#222222";
    y += 60;

    ctx.strokeStyle = "#CFCFCF"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(ESQ, y); ctx.lineTo(DIR, y); ctx.stroke();
    y += LINHA_CAT;

    estado.categorias.forEach((c) => {
      ctx.fillStyle = "#222222";
      ctx.font = "25px Inter, Arial, sans-serif";
      ctx.fillText(c.label || "(categoria sem nome)", ESQ + 16, y);
      ctx.textAlign = "right"; ctx.font = "700 25px Inter, Arial, sans-serif";
      ctx.fillText(formatarMoeda(numeroDoCampo(c.valor), estado.moeda), DIR, y);
      ctx.textAlign = "left";
      ctx.strokeStyle = "#E5E5E5";
      ctx.beginPath(); ctx.moveTo(ESQ, y + 12); ctx.lineTo(DIR, y + 12); ctx.stroke();
      y += LINHA_CAT;
    });

    y += 14;
    ctx.strokeStyle = "#222222"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(ESQ, y); ctx.lineTo(DIR, y); ctx.stroke();
    y += 54;
    const total = estado.categorias.reduce((s, c) => s + numeroDoCampo(c.valor), 0);
    ctx.font = "700 31px Inter, Arial, sans-serif";
    ctx.fillText("TOTAL", ESQ, y);
    ctx.textAlign = "right";
    ctx.fillText(formatarMoeda(total, estado.moeda), DIR, y);
    ctx.textAlign = "left";
    y += 112;

    // Legenda exata do formulário original entre parênteses, embaixo da linha
    // de assinatura (não troca a nomenclatura: "Servo de contas" / "Conferido por").
    async function desenharBloco(dados, legenda, x, largura){
      const linhaY = y + 8;
      if (dados.assinatura) {
        const img = await carregarImagem(dados.assinatura.dataUrl);
        if (img) {
          const alvoW = largura, alvoH = 64;
          const escala = Math.min(alvoW / img.width, alvoH / img.height);
          const iw = img.width * escala, ih = img.height * escala;
          // Pedido do dono: assinatura perto da linha, mas sem sobrepor -
          // 8px de respiro entre a base da assinatura e a linha.
          ctx.drawImage(img, x + (largura - iw) / 2, linhaY - ih - 8, iw, ih);
        }
      }
      ctx.strokeStyle = "#333333"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x, linhaY); ctx.lineTo(x + largura, linhaY); ctx.stroke();
      // Pedido do dono: o nome digitado precisa aparecer embaixo da linha,
      // junto com a assinatura (não só a legenda do formulário original).
      ctx.font = "600 15px Inter, Arial, sans-serif"; ctx.fillStyle = "#222222";
      ctx.textAlign = "center";
      ctx.fillText(dados.nome || "—", x + largura / 2, linhaY + 22);
      ctx.font = "italic 12px Inter, Arial, sans-serif"; ctx.fillStyle = "#757575";
      ctx.fillText(legenda, x + largura / 2, linhaY + 41);
      if (dados.assinatura && dados.assinatura.tipo === "gerada") {
        ctx.font = "italic 10px Inter, Arial, sans-serif";
        ctx.fillText("(assinatura gerada digitalmente a partir do nome)", x + largura / 2, linhaY + 57);
      }
      ctx.textAlign = "left";
    }
    const larguraBloco = (DIR - ESQ - 40) / 2;
    await desenharBloco(estado.responsavel, "(Servo de contas — Assine e escreva o nome)", ESQ, larguraBloco);
    await desenharBloco(estado.conferente, "(Conferido por — Assine e escreva o nome)", ESQ + larguraBloco + 40, larguraBloco);
    y += 118;

    ctx.strokeStyle = "#E5E5E5"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(ESQ, y); ctx.lineTo(DIR, y); ctx.stroke();
    y += 40;
    // Texto do rodapé igual ao formulário original (S-24-T), centralizado.
    ctx.font = "12px Inter, Arial, sans-serif"; ctx.fillStyle = "#757575";
    ctx.textAlign = "center";
    const rodape = [
      "Este formulário deve ser preenchido em duas vias.",
      "O dinheiro e uma via devem ficar com o servo de contas ou ser entregues a ele.",
      "A outra via deve ser entregue ao secretário pela pessoa que conferiu o recibo.",
    ];
    rodape.forEach((linha) => { ctx.fillText(linha, W / 2, y); y += 20; });
    ctx.textAlign = "left";

    ctx.font = "11px Inter, Arial, sans-serif"; ctx.fillStyle = "#9A9A9A";
    ctx.fillText("S-24-T 10/14", ESQ, H - 32);

    return canvas.toDataURL("image/png");
  }

  // ---------- Template de e-mail (logo, banner e HTML do corpo) ----------
  // O logo do e-mail é o MESMO ícone de livro usado no cabeçalho do app (ver
  // index.html, .marca-icone) - nunca a logo real da JW.org, pra não sugerir
  // vínculo oficial. Desenhado 1x em canvas (raster) pra funcionar em qualquer
  // cliente de e-mail, inclusive os que não suportam <svg> inline (ex: Outlook).
  let logoEmailCache = null;
  const iconesEmailCache = {};
  function desenharLogoEmail(){
    if (logoEmailCache) return logoEmailCache;
    const S = 164; // desenhado em 2x (exibido em 82x82 no e-mail) pra ficar nítido em tela retina.
    const canvas = document.createElement("canvas");
    canvas.width = S; canvas.height = S;
    const ctx = canvas.getContext("2d");
    const r = 20;
    ctx.fillStyle = "#4A6DA7";
    ctx.beginPath();
    ctx.moveTo(r, 0); ctx.lineTo(S - r, 0); ctx.quadraticCurveTo(S, 0, S, r);
    ctx.lineTo(S, S - r); ctx.quadraticCurveTo(S, S, S - r, S);
    ctx.lineTo(r, S); ctx.quadraticCurveTo(0, S, 0, S - r);
    ctx.lineTo(0, r); ctx.quadraticCurveTo(0, 0, r, 0);
    ctx.closePath(); ctx.fill();
    // Mesmo ícone de "livro aberto" do cabeçalho do app, escalado de um
    // viewBox 24x24 pra caber dentro do quadrado (margem de ~22%).
    const escala = (S * 0.56) / 24;
    ctx.save();
    ctx.translate((S - 24 * escala) / 2, (S - 24 * escala) / 2);
    ctx.scale(escala, escala);
    ctx.strokeStyle = "#FFFFFF"; ctx.lineWidth = 1.6 / escala; ctx.lineJoin = "round";
    const corpo = new Path2D("M4 5c3-1.5 6-1.5 8 0 2-1.5 5-1.5 8 0v14c-3-1.5-6-1.5-8 0-2-1.5-5-1.5-8 0V5Z");
    ctx.stroke(corpo);
    ctx.beginPath(); ctx.moveTo(12, 5); ctx.lineTo(12, 19); ctx.stroke();
    ctx.restore();
    logoEmailCache = canvas.toDataURL("image/png");
    return logoEmailCache;
  }

  // Ícones dos 3 blocos de resumo (data/total/responsáveis) - pedido do dono:
  // nunca emoji, ícone de verdade (traço azul simples, igual ao estilo do
  // mockup aprovado). Raster (não <svg> inline) pelo mesmo motivo do logo.
  function desenharIconeEmail(tipo){
    if (iconesEmailCache[tipo]) return iconesEmailCache[tipo];
    const S = 144;
    const canvas = document.createElement("canvas");
    canvas.width = S; canvas.height = S;
    const ctx = canvas.getContext("2d");
    ctx.strokeStyle = "#4A6DA7"; ctx.fillStyle = "#4A6DA7";
    ctx.lineWidth = 8; ctx.lineJoin = "round"; ctx.lineCap = "round";
    if (tipo === "calendario") {
      ctx.strokeRect(28, 36, 88, 76);
      ctx.beginPath(); ctx.moveTo(28, 60); ctx.lineTo(116, 60); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(48, 24); ctx.lineTo(48, 44); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(96, 24); ctx.lineTo(96, 44); ctx.stroke();
      [[44, 80], [68, 80], [92, 80], [44, 100], [68, 100]].forEach(([x, y]) => { ctx.beginPath(); ctx.arc(x, y, 4.8, 0, Math.PI * 2); ctx.fill(); });
    } else if (tipo === "moedas") {
      ctx.lineWidth = 7;
      ctx.beginPath(); ctx.arc(56, 64, 32, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(88, 88, 32, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(44, 64); ctx.lineTo(68, 64); ctx.stroke();
    } else { // pessoas
      ctx.lineWidth = 7;
      ctx.beginPath(); ctx.arc(52, 52, 18, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(92, 60, 16, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(52, 108, 34, Math.PI, 0); ctx.stroke();
      ctx.beginPath(); ctx.arc(96, 112, 30, Math.PI, 0); ctx.stroke();
    }
    iconesEmailCache[tipo] = canvas.toDataURL("image/png");
    return iconesEmailCache[tipo];
  }

  // HTML do corpo do e-mail: segue à risca o mockup/especificação técnica
  // aprovados pelo dono (paleta, medidas, estrutura em tabelas + CSS inline,
  // compatível com Gmail/Outlook/Apple Mail). 2 colunas 60/40 no desktop
  // (prévia do recibo real à esquerda / resumo com ícones à direita) que
  // viram 1 coluna empilhada no celular via media query. Nunca redesenha o
  // recibo - a prévia é a MESMA imagem PNG gerada pelo app e anexada
  // (cid:recibo). Duas diferenças deliberadas em relação à especificação,
  // por causa da regra "sem banco de recibos" do ContasSR (nunca guardar o
  // conteúdo do recibo em servidor nenhum, nem temporariamente): (1) a prévia
  // e o logo/ícones vão embutidos no e-mail (cid:, anexos reais), não como
  // URL https hospedada; (2) o botão "Baixar recibo" usa um link data: com o
  // PNG embutido (em vez de uma URL temporária de download) - funciona na
  // maioria dos clientes de e-mail modernos (abre/baixa a imagem), mas o
  // anexo real continua sendo o jeito garantido de obter o arquivo em
  // qualquer cliente.
  function montarHtmlEmail({ dataSomente, total, moeda, nomeResponsavel, nomeConferente }){
    const totalFormatado = escapeHtml(formatarMoeda(total, moeda));
    const dataFormatada = escapeHtml(dataSomente || "—");
    const nomeResp = escapeHtml(nomeResponsavel || "—");
    const nomeConf = escapeHtml(nomeConferente || "—");
    const bloco = (iconeCid, rotulo, valorHtml, destaque) => `
      <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin-bottom:22px;">
        <tr>
          <td width="48" valign="top" style="padding-right:14px;">
            <img src="cid:${iconeCid}" width="32" height="32" alt="" style="display:block;">
          </td>
          <td valign="middle" style="font-family:Arial,Helvetica,sans-serif;">
            <div style="font-size:13px;color:#5F6874;margin-bottom:4px;">${rotulo}</div>
            <div style="font-size:${destaque ? "28px" : "17px"};color:#202936;font-weight:700;line-height:1.3;">${valorHtml}</div>
          </td>
        </tr>
      </table>`;
    const infoBlocos = bloco("icone-calendario", "Data da contagem", dataFormatada, false)
      + bloco("icone-moedas", "Total", totalFormatado, true)
      + bloco("icone-pessoas", "Responsáveis",
          `${nomeResp} <span style="font-weight:400;color:#5F6874;">(responsável)</span><br>${nomeConf} <span style="font-weight:400;color:#5F6874;">(conferente)</span>`, false);

    return `<!doctype html>
<html lang="pt-BR" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]-->
<title>ContasSR — Recibo de Contagem</title>
<style>
  body,table,td{font-family:Arial,Helvetica,sans-serif;}
  body{margin:0;padding:0;background-color:#F5F6F8;}
  img{border:0;outline:none;text-decoration:none;}
  @media screen and (max-width:680px){
    .wrapper{width:100% !important;}
    .corpo-padding{padding-left:18px !important;padding-right:18px !important;}
    .cabecalho-padding{padding-left:18px !important;padding-right:18px !important;}
    .rodape-padding{padding-left:18px !important;padding-right:18px !important;}
    .coluna-recibo,.coluna-info{display:block !important;width:100% !important;max-width:100% !important;padding-right:0 !important;}
    .coluna-recibo{padding-bottom:24px !important;}
    .btn-baixar-td{width:100% !important;display:block !important;}
    .btn-baixar-link{display:block !important;text-align:center !important;}
  }
</style>
</head>
<body style="margin:0;padding:0;background-color:#F5F6F8;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">Comprovante da contagem de donativos realizada na congregação.</div>
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background-color:#F5F6F8;">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" cellpadding="0" cellspacing="0" width="1000" class="wrapper" style="width:1000px;max-width:1000px;background-color:#FFFFFF;border-radius:10px;overflow:hidden;">

<tr><td class="cabecalho-padding" style="padding:24px 36px;background-color:#EAF1FA;">
  <table role="presentation" cellpadding="0" cellspacing="0"><tr>
    <td width="82" valign="middle"><img src="cid:logo" width="82" height="82" alt="ContasSR" style="display:block;border-radius:14px;"></td>
    <td style="padding-left:20px;border-left:1px solid #A9BBD2;">
      <div style="font-family:Arial,Helvetica,sans-serif;font-size:28px;font-weight:700;color:#202936;line-height:1.15;">ContasSR</div>
      <div style="font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#4A6DA7;letter-spacing:.5px;">CONTAS SALÃO DO REINO</div>
    </td>
  </tr></table>
</td></tr>

<tr><td class="corpo-padding" style="padding:32px 45px 8px;">
  <div style="font-family:Arial,Helvetica,sans-serif;font-size:32px;font-weight:700;color:#202936;margin-bottom:12px;">RECIBO DE CONTAGEM</div>
  <div style="font-family:Arial,Helvetica,sans-serif;font-size:18px;color:#5F6874;line-height:1.5;margin-bottom:28px;">Em anexo está o recibo da contagem de donativos realizada na congregação.</div>
</td></tr>

<tr><td class="corpo-padding" style="padding:0 45px;">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%"><tr>
    <td class="coluna-recibo" width="540" valign="top" style="width:540px;padding-right:40px;padding-bottom:28px;">
      <img src="cid:recibo" width="540" alt="Prévia do recibo gerado" style="display:block;width:100%;max-width:540px;height:auto;border:1px solid #E1E5EA;border-radius:12px;">
    </td>
    <td class="coluna-info" width="330" valign="top" style="width:330px;">
      ${infoBlocos}
    </td>
  </tr></table>
</td></tr>

<tr><td class="corpo-padding" style="padding:4px 45px 36px;">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%"><tr>
    <td style="background-color:#F5F6F8;border-radius:9px;padding:14px 20px;">
      <span style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#5F6874;">O comprovante (PNG em alta resolução) está anexado a este e-mail.</span>
    </td>
  </tr></table>
</td></tr>

<tr><td class="rodape-padding" style="border-top:2px solid #4A6DA7;background-color:#F5F6F8;padding:22px 36px;">
  <div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;color:#5F6874;line-height:1.6;text-align:center;">
    Mensagem automática enviada pelo ContasSR.<br>
    Ferramenta para preenchimento e compartilhamento de recibos de contagem.
  </div>
</td></tr>

</table>
</td></tr>
</table>
</body>
</html>`;
  }

  document.getElementById("btn-finalizar").addEventListener("click", async () => {
    const btn = document.getElementById("btn-finalizar");
    btn.disabled = true; btn.textContent = "Gerando…";
    try {
      const agora = new Date();
      dataSomente = agora.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
      horaSomente = agora.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
      dataHoraAtual = dataSomente + ", " + horaSomente + " (horário de Brasília)";
      pngAtualDataUrl = await desenharRecibo();
      // Nome do anexo no padrão ContasSR_Recibo_{data}_{id curto}.png.
      pngAtualNomeArquivo = "ContasSR_Recibo_" + dataSomente.replace(/\//g, "-") + "_" + uid().slice(0, 6) + ".png";

      const cfg = lerConfig();
      if (cfg.lembrarEmailConferente) {
        cfg.emailConferenteLembrado = estado.emailConferente;
        salvarConfig(cfg);
      }

      document.getElementById("recibo-preview-wrap").innerHTML = `<img src="${pngAtualDataUrl}" alt="Comprovante do recibo">`;
      document.getElementById("msg-envio").classList.add("hidden");
      mostrarTela("tela-conclusao");

      // Pedido do dono: se já tem e-mail configurado, envia automaticamente ao
      // finalizar (sem precisar clicar em "Enviar por e-mail" de novo).
      const destinatarios = destinatariosConfigurados();
      if (destinatarios.length > 0) enviarEmailAgora(destinatarios);
    } finally {
      btn.disabled = false;
      atualizarBotaoFinalizar();
    }
  });

  // ---------- Tela de conclusão: visualizar / compartilhar / e-mail / baixar ----------
  document.getElementById("btn-visualizar").addEventListener("click", () => {
    const w = window.open("");
    if (w) w.document.write(`<title>Comprovante</title><img src="${pngAtualDataUrl}" style="max-width:100%;">`);
  });

  function dataUrlParaBlob(dataUrl){
    const partes = dataUrl.split(",");
    const bin = atob(partes[1]);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: "image/png" });
  }

  // Texto que acompanha o compartilhamento (WhatsApp etc.) - pedido do dono:
  // em vez de um título genérico, repetir os dados reais do recibo (data,
  // categorias, total em negrito, nomes), igual ao resumo que já vai no e-mail.
  function montarTextoCompartilhar(){
    const linhasCategorias = estado.categorias
      .map((c) => (c.label || "(categoria sem nome)") + ": " + formatarMoeda(numeroDoCampo(c.valor), estado.moeda))
      .join("\n");
    const total = estado.categorias.reduce((s, c) => s + numeroDoCampo(c.valor), 0);
    return [
      "Recibo ContasSR",
      "Data: " + (dataSomente || "—"),
      "",
      linhasCategorias,
      "",
      "*Total: " + formatarMoeda(total, estado.moeda) + "*",
      "",
      "Servo de contas: " + (estado.responsavel.nome || "—"),
      "Conferido por: " + (estado.conferente.nome || "—"),
    ].join("\n");
  }

  document.getElementById("btn-compartilhar").addEventListener("click", async () => {
    const blob = dataUrlParaBlob(pngAtualDataUrl);
    const file = new File([blob], pngAtualNomeArquivo, { type: "image/png" });
    const texto = montarTextoCompartilhar();
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: "Recibo ContasSR", text: texto }); return; }
      catch { /* usuário cancelou ou falhou - cai no download abaixo */ }
    }
    baixarPng();
  });

  function baixarPng(){
    const a = document.createElement("a");
    a.href = pngAtualDataUrl; a.download = pngAtualNomeArquivo;
    a.click();
  }
  document.getElementById("btn-baixar").addEventListener("click", baixarPng);

  // Lista de destinatários configurados (responsável + conferente do recibo
  // atual, servo de contas + secretário salvos nas configurações). Usada tanto
  // pelo botão manual "Enviar por e-mail" quanto pelo envio automático ao
  // finalizar (ver btn-finalizar), e também pra decidir o texto do botão de
  // finalizar - pedido do dono: "se o email ta preenchido deveria mandar".
  function destinatariosConfigurados(){
    const cfg = lerConfig();
    // Importante: NÃO usar cfg.emailServoContas aqui - estado.emailResponsavel
    // já começa como uma cópia dele (preenchido sozinho em todo recibo novo),
    // mas é editável por recibo. Se usássemos os dois, limpar o campo do
    // formulário pra não enviar desta vez não adiantaria nada (o e-mail salvo
    // na engrenagem continuaria entrando por fora, sem o usuário perceber).
    return [...new Set(
      [estado.emailResponsavel, estado.emailConferente, cfg.emailSecretario]
        .map((e) => (e || "").trim().toLowerCase()).filter((e) => EMAIL_RE.test(e))
    )];
  }

  async function enviarEmailAgora(destinatarios, { textoBotaoOcioso, textoBotaoEnviando } = {}){
    const msgEl = document.getElementById("msg-envio");
    if (destinatarios.length === 0) {
      msgEl.className = "msg-envio erro"; msgEl.textContent = "Nenhum e-mail informado (responsável, conferente ou servo de contas, nas configurações).";
      return;
    }
    const btn = document.getElementById("btn-enviar-email");
    const ocioso = textoBotaoOcioso || "Enviar por e-mail";
    btn.disabled = true; btn.textContent = textoBotaoEnviando || "Enviando…";
    msgEl.className = "msg-envio hidden";
    try {
      const total = estado.categorias.reduce((s, c) => s + numeroDoCampo(c.valor), 0);
      const html = montarHtmlEmail({
        dataSomente, total, moeda: estado.moeda,
        nomeResponsavel: estado.responsavel.nome, nomeConferente: estado.conferente.nome,
      });
      const resp = await fetch(FUNCAO_EMAIL_URL, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          destinatarios,
          assunto: "ContasSR — Recibo de Contagem (" + (dataSomente || "") + ")",
          html,
          pngBase64: pngAtualDataUrl.split(",")[1],
          logoBase64: desenharLogoEmail().split(",")[1],
          iconeCalendarioBase64: desenharIconeEmail("calendario").split(",")[1],
          iconeMoedasBase64: desenharIconeEmail("moedas").split(",")[1],
          iconePessoasBase64: desenharIconeEmail("pessoas").split(",")[1],
          nomeArquivo: pngAtualNomeArquivo,
          dataHora: dataHoraAtual,
        }),
      });
      const data = await resp.json().catch(() => null);
      if (data && data.ok) {
        // Usa o número real de envios confirmados pelo servidor (data.enviados),
        // não o total de destinatários pedidos - um endereço inválido pode
        // falhar no Resend sem travar o envio aos demais.
        const n = typeof data.enviados === "number" ? data.enviados : destinatarios.length;
        msgEl.className = "msg-envio ok";
        msgEl.textContent = n < destinatarios.length
          ? "E-mail enviado para " + n + " de " + destinatarios.length + " destinatário(s) (algum endereço pode estar incorreto)."
          : "E-mail enviado para " + n + " destinatário(s).";
      } else {
        const motivos = {
          limite_de_envios: "Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente de novo.",
          envio_nao_configurado: "O envio por e-mail ainda não está configurado neste servidor.",
        };
        msgEl.className = "msg-envio erro";
        msgEl.textContent = (data && motivos[data.motivo]) || "Não foi possível enviar agora. O comprovante continua disponível para baixar ou compartilhar.";
      }
    } catch {
      msgEl.className = "msg-envio erro";
      msgEl.textContent = "Erro de conexão ao enviar. O comprovante continua disponível para baixar ou compartilhar.";
    } finally {
      btn.disabled = false; btn.textContent = ocioso;
    }
  }

  document.getElementById("btn-enviar-email").addEventListener("click", () => enviarEmailAgora(destinatariosConfigurados()));
})();
