(function(){
"use strict";
var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
function $(s,c){return (c||document).querySelector(s)}
function $all(s,c){return Array.prototype.slice.call((c||document).querySelectorAll(s))}
function esc(s){return s.replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}

/* mascote fiel, injetado onde a cena pede */
var MASCOT = '<svg class="mascot" viewBox="0 0 500 500" shape-rendering="geometricPrecision" aria-hidden="true" focusable="false">'
 + '<g class="rig-body">'
 + '<path class="m-fill" d="M 53 372 C 41 360, 35 345, 35 329 A 36 43 0 0 1 71 286 A 30 25 0 0 1 101 311 A 18 17 0 0 1 83 328 C 78 342, 78 350, 88 354 A 40 45 0 0 0 53 372 Z" fill="var(--mascot-body)" stroke="none"/>'
 + '<path class="m-fill" d="M 447 372 C 459 360, 465 345, 465 329 A 36 43 0 0 0 429 286 A 30 25 0 0 0 399 311 A 18 17 0 0 0 417 328 C 422 342, 422 350, 412 354 A 40 45 0 0 1 447 372 Z" fill="var(--mascot-body)" stroke="none"/>'
 + '<path class="m-fill" d="M 88 354 C 122 354, 141.8 325.8, 126 301 A 147 147 0 1 1 374 301 C 358.2 325.8, 378 354, 412 354 A 40 45 0 0 1 452 399 A 52 53 0 0 1 400 452 C 380 452, 362 447, 351 434 A 53 53 0 0 1 303 465 A 53 53 0 0 1 250 412 A 53 53 0 0 1 197 465 A 53 53 0 0 1 149 434 C 138 447, 120 452, 100 452 A 52 53 0 0 1 48 399 A 40 45 0 0 1 88 354 Z" fill="var(--mascot-body)" stroke="none"/>'
 + '<path class="m-line" d="M 53 372 C 41 360, 35 345, 35 329 A 36 43 0 0 1 71 286 A 30 25 0 0 1 101 311 A 18 17 0 0 1 83 328 A 13 14 0 0 1 70 314" fill="none" stroke="var(--mascot-line)" stroke-width="16.5" stroke-linecap="round" stroke-linejoin="round"/>'
 + '<path class="m-line" d="M 447 372 C 459 360, 465 345, 465 329 A 36 43 0 0 0 429 286 A 30 25 0 0 0 399 311 A 18 17 0 0 0 417 328 A 13 14 0 0 0 430 314" fill="none" stroke="var(--mascot-line)" stroke-width="16.5" stroke-linecap="round" stroke-linejoin="round"/>'
 + '<path class="m-line" d="M 88 354 C 122 354, 141.8 325.8, 126 301 A 147 147 0 1 1 374 301 C 358.2 325.8, 378 354, 412 354" fill="none" stroke="var(--mascot-line)" stroke-width="16.5" stroke-linecap="round" stroke-linejoin="round"/>'
 + '<path class="m-line" d="M 149 434 C 138 447, 120 452, 100 452 A 52 53 0 0 1 48 399 A 40 45 0 0 1 88 354 A 29 31 0 0 1 117 385 A 21 27 0 0 1 96 412 A 17 17 0 0 1 79 395 A 8 11 0 0 1 86 384" fill="none" stroke="var(--mascot-line)" stroke-width="16.5" stroke-linecap="round" stroke-linejoin="round"/>'
 + '<path class="m-line" d="M 351 434 C 362 447, 380 452, 400 452 A 52 53 0 0 0 452 399 A 40 45 0 0 0 412 354 A 29 31 0 0 0 383 385 A 21 27 0 0 0 404 412 A 17 17 0 0 0 421 395 A 8 11 0 0 0 414 384" fill="none" stroke="var(--mascot-line)" stroke-width="16.5" stroke-linecap="round" stroke-linejoin="round"/>'
 + '<path class="m-line" d="M 250 368 L 250 412 A 53 53 0 0 1 197 465 A 53 53 0 0 1 144 412 A 42 45 0 0 1 186 367 A 34 32 0 0 1 220 399 A 24 27 0 0 1 196 426 A 21 20 0 0 1 175 406 A 8 12 0 0 1 183 394" fill="none" stroke="var(--mascot-line)" stroke-width="16.5" stroke-linecap="round" stroke-linejoin="round"/>'
 + '<path class="m-line" d="M 250 368 L 250 412 A 53 53 0 0 0 303 465 A 53 53 0 0 0 356 412 A 42 45 0 0 0 314 367 A 34 32 0 0 0 280 399 A 24 27 0 0 0 304 426 A 21 20 0 0 0 325 406 A 8 12 0 0 0 317 394" fill="none" stroke="var(--mascot-line)" stroke-width="16.5" stroke-linecap="round" stroke-linejoin="round"/>'
 + '</g>'
 + '<g class="m-bow">'
 + '<path d="M 211 299 C 211 295, 215 293, 219 295 L 244 307 L 244 325 L 219 337 C 215 339, 211 337, 211 333 Z" fill="var(--mascot-bow)"/>'
 + '<path d="M 289 299 C 289 295, 285 293, 281 295 L 256 307 L 256 325 L 281 337 C 285 339, 289 337, 289 333 Z" fill="var(--mascot-bow)"/>'
 + '<rect x="239" y="304" width="22" height="24" rx="7" fill="var(--mascot-bow)"/>'
 + '</g>'
 + '<rect class="m-eye" x="195" y="176" width="28" height="71" rx="14"/>'
 + '<rect class="m-eye" x="277" y="176" width="28" height="71" rx="14"/>'
 + '<g class="m-hatg"><g transform="translate(332, 92) rotate(27.5)">'
 + '<rect x="-42" y="-64" width="84" height="66" rx="22" class="m-hat" stroke="var(--mascot-hat)" stroke-width="8"/>'
 + '<rect x="-33" y="-18" width="66" height="14" rx="2" class="m-band"/>'
 + '<path class="m-brim" d="M -64 -2 Q 0 11 64 -2" fill="none" stroke="var(--mascot-hat)" stroke-width="15" stroke-linecap="round"/>'
 + '</g></g></svg>';
$all("[data-mascot]").forEach(function(el){
  el.innerHTML = MASCOT;
  var svg = $(".mascot", el);
  svg.classList.add("live");
  if(el.getAttribute("data-mascot") === "follow") svg.classList.add("follow");
});


/* topo */
var top = $("#top");
window.addEventListener("scroll", function(){
  top.classList.toggle("scrolled", window.scrollY > 8);
}, {passive:true});

/* aviso curto */
var toast = $("#toast"), toastTimer = null;
function showToast(msg){
  toast.textContent = msg;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function(){ toast.classList.remove("show"); }, 3400);
}

/* rotator da tese + cenas da conversa (a demo do hero usa as mesmas) */
var scenes = [
  { ask:"Dentista terça às 15h", reply:"Marcado. Sem conflitos na sua agenda.",
    proof:'<span class="tile blue"><svg class="ic"><use href="#i-cal"/></svg></span><span class="grow"><b>Dentista</b><small>Terça, 15:00 · Google Agenda</small></span><span class="check"><svg class="ic"><use href="#i-check"/></svg></span>' },
  { ask:"Tem algum e-mail urgente hoje?", reply:"Sim — Ana Souza pediu retorno na proposta.",
    proof:'<span class="tile pink"><svg class="ic"><use href="#i-mail"/></svg></span><span class="grow"><b>Ana Souza · Proposta</b><small>Responder hoje · Gmail</small></span><span class="pill red">Urgente</span>' },
  { ask:"Quanto gastei com Uber esse mês?", reply:"R$ 212,40 em 14 corridas (+18% vs média).",
    proof:'<span class="tile green"><svg class="ic"><use href="#i-wallet"/></svg></span><span class="grow"><b>Uber · este mês</b><small>14 corridas · Nubank</small></span><span class="val">R$ 212</span>' },
  { ask:"Todo dia às 7h30, me manda um resumo do meu dia", reply:"Bot ativado. Seu resumo chega às 7h30 no WhatsApp.",
    proof:'<span class="tile amber"><svg class="ic"><use href="#i-target"/></svg></span><span class="grow"><b>Resumo da manhã</b><small>Todo dia · 07:30 · WhatsApp</small></span><span class="pill green">Ativo</span>' }
];
function sceneHTML(sc){
  return '<div class="bubble">'+esc(sc.ask)+'</div>'
    + '<p class="reply">'+esc(sc.reply)+'</p>'
    + '<div class="proof">'+sc.proof+'</div>';
}
var heroChat = $("#heroChat");
var sceneIdx = 0, heroBusy = false;
function setRotator(idx){
  var rot = $("#heroRotator");
  $all("span", rot).forEach(function(sp){ sp.style.transform = "translateY(-"+(idx*100)+"%)"; });
  $all("[data-topic]").forEach(function(btn){
    var on = +btn.getAttribute("data-topic") === idx;
    btn.classList.toggle("on", on);
    btn.setAttribute("aria-pressed", on ? "true" : "false");
  });
}
function renderScene(idx){
  sceneIdx = idx;
  heroChat.innerHTML = sceneHTML(scenes[idx]);
  setRotator(idx);
}
renderScene(0);

/* pedido no hero: a conversa responde com prova */
function answerFor(q){
  var t = q.toLowerCase();
  if(/dentista|agenda|reuni|compromisso|marca/.test(t)) return scenes[0];
  if(/e-?mail|urgente|ana|proposta/.test(t)) return scenes[1];
  if(/uber|gastei|gasto|finan|fatura|cart/.test(t)) return scenes[2];
  if(/resumo|rotina|7h|manh|lembra/.test(t)) return scenes[3];
  if(/isa|whats|responde|mensagem/.test(t)) return {
    ask:q, reply:"Rascunho pronto. Posso enviar?",
    proof:'<span class="tile green"><svg class="ic"><use href="#i-chat"/></svg></span><span class="grow"><b>Para Isa · WhatsApp</b><small>Oi! Chego às 19h.</small></span><span class="pill green">Aguardando você</span>' };
  return { ask:q, reply:"Entendi. Preparo e te mostro antes de fazer qualquer coisa.",
    proof:'<span class="tile neutral"><svg class="ic"><use href="#i-check"/></svg></span><span class="grow"><b>Pedido registrado</b><small>Confirmação antes de agir, sempre</small></span>' };
}
function askHero(q){
  q = (q||"").trim();
  if(!q || heroBusy) return;
  heroBusy = true;
  var sc = answerFor(q), idx = scenes.indexOf(sc);
  if(idx >= 0){ sceneIdx = idx; setRotator(idx); }
  $all("#heroSuggest button").forEach(function(b){ b.classList.remove("demo-hot"); });
  heroChat.innerHTML = '<div class="bubble">'+esc(q)+'</div>'
    + '<div class="thinking"><span class="dots"><i></i><i></i><i></i></span>Vito está preparando…</div>';
  setTimeout(function(){
    heroChat.innerHTML = sceneHTML({ask:q, reply:sc.reply, proof:sc.proof});
    heroBusy = false;
  }, reduced ? 60 : 850);
}
$("#heroForm").addEventListener("submit", function(e){
  e.preventDefault();
  var input = $("#heroInput");
  askHero(input.value);
  input.value = "";
});
$all("#heroSuggest button").forEach(function(btn){
  btn.addEventListener("click", function(){ askHero(btn.getAttribute("data-ask")); });
});
/* bolhas de assunto: tocar troca a conversa inteira */
$all("[data-topic]").forEach(function(btn){
  btn.addEventListener("click", function(){
    askHero(scenes[+btn.getAttribute("data-topic")].ask);
  });
});
$("#heroMic").addEventListener("click", function(){
  showToast("No app, você conversa por voz ao vivo ou manda áudio e foto — aqui, escreva do seu jeito.");
  $("#heroInput").focus();
});

/* data dinâmica em Planos para nunca parecer defasado */
var planosDateEl = $("#planosDate");
if(planosDateEl){
  var dNow = new Date().toLocaleDateString("pt-BR", { weekday:"long", day:"numeric", month:"long" });
  planosDateEl.textContent = dNow.charAt(0).toUpperCase() + dNow.slice(1);
}

/* votação do plano em grupo */
var votes = {praia:68, serra:32}, myVote = null, voteShown = {praia:68, serra:32}, voteRaf = null;
function renderVote(animate){
  $all(".vote-opt").forEach(function(btn){
    var key = btn.getAttribute("data-vote");
    $(".fill", btn).style.width = votes[key] + "%";
    var picked = myVote === key;
    btn.classList.toggle("picked", picked);
    btn.setAttribute("aria-pressed", picked ? "true" : "false");
  });
  if(!animate || reduced){
    voteShown = {praia:votes.praia, serra:votes.serra};
    $all(".vote-opt").forEach(function(btn){
      $(".pct", btn).textContent = votes[btn.getAttribute("data-vote")] + "%";
    });
    return;
  }
  var from = {praia:voteShown.praia, serra:voteShown.serra}, start = null;
  cancelAnimationFrame(voteRaf);
  function step(ts){
    if(!start) start = ts;
    var p = Math.min((ts-start)/650, 1), e = 1 - Math.pow(1-p, 3);
    $all(".vote-opt").forEach(function(btn){
      var key = btn.getAttribute("data-vote");
      voteShown[key] = from[key] + (votes[key]-from[key]) * e;
      $(".pct", btn).textContent = Math.round(voteShown[key]) + "%";
    });
    if(p < 1) voteRaf = requestAnimationFrame(step);
  }
  voteRaf = requestAnimationFrame(step);
}
function castVote(key){
  if(myVote === key) return;
  if(myVote){ votes[myVote] -= 4; votes[key] += 4; }
  else { votes[key] += 4; votes[key==="praia"?"serra":"praia"] -= 4; }
  myVote = key;
  renderVote(true);
  $("#voteFoot").textContent = "Voto registrado: " + (key==="praia"?"Praia":"Serra") + ". O Vito avisa o grupo quando fechar.";
}
function resetVote(){
  $("#treinoStatus").classList.remove("show");
  if(myVote) return; /* seu voto fica: a demo não apaga nem vota por você */
  votes = {praia:68, serra:32};
  renderVote(true);
  if($(".vote-foot")) $("#voteFoot").textContent = "Seu voto entra na hora. A rede entre Vitos avisa o grupo sem expor sua agenda.";
}
function demoGroupVote(){
  if(myVote) return;
  votes = {praia:72, serra:28};
  renderVote(true);
  $("#voteFoot").textContent = "Isa votou em Praia agora. Falta o seu voto.";
}
$all(".vote-opt").forEach(function(btn){
  btn.addEventListener("click", function(){ castVote(btn.getAttribute("data-vote")); });
});
renderVote(false);

/* rotinas: liga/desliga e cria por frase */
function routineCount(){
  var all = $all("#routineList .toggle");
  var on = all.filter(function(t){ return t.getAttribute("aria-checked")==="true"; }).length;
  $("#routineCount").textContent = on + " de " + all.length + " ativas";
}
function setToggle(t, on){
  t.setAttribute("aria-checked", on ? "true" : "false");
  $(".grow", t.closest(".row")).classList.toggle("off", !on);
  var chip = $('.orbit-chip[data-routine="'+t.getAttribute("aria-label")+'"]');
  if(chip){ chip.classList.toggle("off", !on); chip.setAttribute("aria-pressed", on ? "true" : "false"); }
  var next = $('[data-next="'+t.getAttribute("aria-label")+'"]');
  if(next) next.classList.toggle("off", !on);
  routineCount();
}
function bindToggle(t){
  t.addEventListener("click", function(){
    setToggle(t, t.getAttribute("aria-checked") !== "true");
  });
}
function createRoutine(name, sub, isDemo){
  var row = document.createElement("div");
  row.className = "row enter";
  if(isDemo) row.setAttribute("data-demo-row","1");
  row.innerHTML = '<span class="tile amber"><svg class="ic"><use href="#i-bell"/></svg></span>'
    + '<span class="grow"><b>'+esc(name)+'</b><small>'+esc(sub)+'</small></span>'
    + '<button class="toggle" type="button" role="switch" aria-checked="true" aria-label="'+esc(name)+'"></button>';
  $("#routineList").appendChild(row);
  bindToggle($(".toggle", row));
  routineCount();
  return row;
}
function resetRoutines(){
  var demoRows = $all("#routineList [data-demo-row]");
  demoRows.forEach(function(r){ r.classList.add("leave"); });
  var baseline = [true,true,true,false];
  $all("#routineList .row:not([data-demo-row]) .toggle").slice(0,4).forEach(function(t,i){
    setToggle(t, baseline[i]);
  });
  $("#routineInput").value = "";
  return new Promise(function(res){
    setTimeout(function(){
      demoRows.forEach(function(r){ r.remove(); });
      routineCount();
      res();
    }, demoRows.length && !reduced ? 330 : 0);
  });
}
$all("#routineList .toggle").forEach(bindToggle);
routineCount();
$("#routineForm").addEventListener("submit", function(e){
  e.preventDefault();
  var input = $("#routineInput"), text = input.value.trim();
  if(!text) return;
  var name = text.replace(/^me lembra de\s+/i, "").replace(/^criar rotina:?\s*/i, "");
  name = name.charAt(0).toUpperCase() + name.slice(1);
  createRoutine(name, "Criada agora · o Vito acompanha por você", false);
  input.value = "";
  showToast("Rotina criada: " + name);
});

/* finanças: abas com indicador deslizante, olho, filtros, count-up */
var finTabs = $("#finTabs"), thumb = $(".thumb", finTabs);
function moveThumb(btn){
  thumb.style.width = btn.offsetWidth + "px";
  thumb.style.transform = "translateX(" + btn.offsetLeft + "px)";
}
function selectPane(btn, replayBars){
  $all("button", finTabs).forEach(function(b){
    b.classList.toggle("on", b===btn);
    b.setAttribute("aria-selected", b===btn ? "true" : "false");
  });
  moveThumb(btn);
  var pane = btn.getAttribute("data-pane");
  $all(".fin-pane").forEach(function(p){ p.classList.toggle("on", p.getAttribute("data-pane")===pane); });
  if(replayBars !== false){
    $all(".fin-pane.on .bar").forEach(function(bar){ requestAnimationFrame(function(){ bar.classList.add("go"); }); });
  }
}
function finTab(pane){ return $('button[data-pane="'+pane+'"]', finTabs); }
$all("button", finTabs).forEach(function(btn){
  btn.addEventListener("click", function(){ selectPane(btn); });
});
window.addEventListener("resize", function(){ moveThumb($("button.on", finTabs)); });
moveThumb($("button.on", finTabs));

var finEye = $("#finEye");
function setEye(hidden){
  $("#finBody").classList.toggle("hidden-values", hidden);
  finEye.setAttribute("aria-pressed", hidden ? "true" : "false");
  finEye.setAttribute("aria-label", hidden ? "Mostrar valores" : "Esconder valores");
  finEye.innerHTML = '<svg class="ic"><use href="#i-'+(hidden?"eyeoff":"eye")+'"/></svg>';
}
finEye.addEventListener("click", function(){
  setEye(!$("#finBody").classList.contains("hidden-values"));
});
function syncFin(silent){
  var btn = $("#finSync");
  btn.classList.remove("fin-sync-spin"); void btn.offsetWidth; btn.classList.add("fin-sync-spin");
  $("#finSub").textContent = "Sincronizado agora · 2 bancos";
  if(!silent) showToast("Sincronizado com os 2 bancos via Pluggy.");
}
$("#finSync").addEventListener("click", function(){ syncFin(false); });
function setFilter(name){
  $all("#extratoFilters .fchip").forEach(function(c){
    c.classList.toggle("on", c.getAttribute("data-filter")===name);
  });
  $all("#extratoRows .row").forEach(function(row){
    var show = (name==="tudo" || row.getAttribute("data-kind")===name);
    row.style.display = show ? "" : "none";
    if(show && !reduced){
      row.classList.remove("enter"); void row.offsetWidth; row.classList.add("enter");
    }
  });
}
$all("#extratoFilters .fchip").forEach(function(chip){
  chip.addEventListener("click", function(){ setFilter(chip.getAttribute("data-filter")); });
});
function resetFin(){
  selectPane(finTab("geral"), false);
  setFilter("tudo");
  setEye(false);
  $("#finSub").textContent = "2 bancos conectados";
  $all("#budget .bar").forEach(function(bar){ bar.classList.remove("go"); });
}
/* números-herói sobem uma vez por entrada, sem virar cassino */
function fmtCount(v, fmt){
  if(fmt === "br2") return v.toLocaleString("pt-BR",{minimumFractionDigits:2, maximumFractionDigits:2});
  if(fmt === "pct") return Math.round(v) + "%";
  if(fmt === "mil1") return v.toFixed(1).replace(".",",") + " mil";
  return Math.round(v).toLocaleString("pt-BR");
}
function animateCount(el){
  if(!el || el.getAttribute("data-counted")) return;
  el.setAttribute("data-counted","1");
  var target = parseFloat(el.getAttribute("data-count")), fmt = el.getAttribute("data-fmt");
  if(reduced || !isFinite(target)){ el.textContent = fmtCount(target, fmt); return; }
  var dur = fmt === "mil1" || fmt === "pct" ? 850 : 1150, start = null;
  function step(ts){
    if(!start) start = ts;
    var p = Math.min((ts-start)/dur, 1), e = 1 - Math.pow(1-p, 3);
    el.textContent = fmtCount(target * e, fmt);
    if(p < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}
if("IntersectionObserver" in window){
  var countIO = new IntersectionObserver(function(entries){
    entries.forEach(function(en){
      if(en.isIntersecting){ animateCount(en.target); countIO.unobserve(en.target); }
    });
  }, {threshold:.4});
  $all("[data-count]").forEach(function(el){ countIO.observe(el); });
} else {
  $all("[data-count]").forEach(animateCount);
}
function countRecap(){
  $all("#budget .bar").forEach(function(bar){ bar.classList.add("go"); });
  animateCount($("#recapCount"));
  $all("#budget [data-count]").forEach(animateCount);
}

/* confirmação: ajustar e enviar */
var draftBox = $("#draftBox"), editing = false, sent = false;
function setDraft(text){
  draftBox.innerHTML = '<small>Para Isa · WhatsApp</small><p id="draftText">'+esc(text)+'</p>';
}
function startEdit(focus){
  if(sent || editing) return;
  editing = true;
  var current = $("#draftText") ? $("#draftText").textContent : "Oi! Chego às 19h.";
  draftBox.innerHTML = '<small>Para Isa · WhatsApp</small><textarea id="draftEdit" aria-label="Editar rascunho">'+esc(current)+'</textarea>';
  $("#confirmEdit").textContent = "Salvar ajuste";
  if(focus) $("#draftEdit").focus();
}
function saveEdit(silent){
  if(!editing) return;
  editing = false;
  var val = $("#draftEdit").value.trim() || "Oi! Chego às 19h.";
  setDraft(val);
  $("#confirmEdit").textContent = "Ajustar";
  if(!silent) showToast("Rascunho ajustado. Ainda não foi enviado.");
}
function sendDraft(silent){
  if(sent) return;
  if(editing) saveEdit(true);
  sent = true;
  $("#confirmActions").hidden = true;
  var done = $("#confirmDone");
  done.hidden = false;
  done.classList.remove("done-line"); void done.offsetWidth; done.classList.add("done-line");
  if(!silent) showToast("Mensagem enviada para Isa.");
}
function resetConfirm(){
  editing = false; sent = false;
  setDraft("Oi! Chego às 19h.");
  $("#confirmEdit").textContent = "Ajustar";
  $("#confirmActions").hidden = false;
  $("#confirmDone").hidden = true;
}
$("#confirmEdit").addEventListener("click", function(){
  if(editing) saveEdit(false); else startEdit(true);
});
$("#confirmSend").addEventListener("click", function(){ sendDraft(false); });

/* você: revogar / reconectar */
function setConn(row, off, silent){
  row.classList.toggle("is-off", off);
  var idx = $all("#connList .conn-row").indexOf(row), beam = document.getElementById("beam-"+idx);
  if(beam) beam.classList.toggle("dim", off);
  var btn = $("button", row), name = $("b", row).textContent;
  btn.textContent = off ? "Reconectar" : "Revogar";
  btn.className = off ? "reconnect" : "revoke";
  if(!silent) showToast(off ? name + " desconectado. O acesso acabou." : name + " reconectado.");
}
$all("#connList .conn-row").forEach(function(row){
  $("button", row).addEventListener("click", function(){
    setConn(row, !row.classList.contains("is-off"), false);
  });
});
function resetConns(){
  $all("#connList .conn-row").forEach(function(row){ setConn(row, false, true); });
  $("#histSmall").textContent = "O que o Vito fez por você";
}

/* ===== uso ao vivo: cada janela e cena se usa sozinha em loop =====
   Dedo fantasma viaja em arco com velocidade em sino, antecipa sobre o alvo,
   aperta (press + ripple), o resultado acontece na própria UI e ele sai da
   frente pra você ver. Só roda com a seção na tela; tocar num controle
   assume a cena por 18s e a demo retoma do começo. Reduced-motion: nada roda. */
var DEMO_CANCEL = {cancelled:true};
function Demo(surface, sequence, reset){
  this.surface = surface; this.sequence = sequence; this.reset = reset;
  this.touch = document.createElement("div");
  this.touch.className = "touch"; this.touch.setAttribute("aria-hidden","true");
  surface.appendChild(this.touch);
  this.x = Math.max(60, surface.clientWidth - 72);
  this.y = Math.max(120, surface.clientHeight - 168);
  this.scale = 1; this.opacity = 0;
  this.token = 0; this.running = false; this.visible = false;
  this.holdUntil = 0; this.resumeTimer = null; this.broken = false; this.first = true;
  this.place();
  var self = this;
  function hold(){
    self.holdUntil = Date.now() + 18000;
    self.stop();
    clearTimeout(self.resumeTimer);
    self.resumeTimer = setTimeout(function(){ self.maybeStart(); }, 18200);
  }
  surface.addEventListener("click", function(e){
    if(e.target.closest("#peek")) return;
    if(e.target.closest("button,a,input,textarea,[role='switch']")) hold();
  }, true);
  surface.addEventListener("input", hold, true);
  surface.addEventListener("submit", hold, true);
  surface.addEventListener("focusin", function(e){
    if(e.target.matches("input,textarea")) hold();
  }, true);
}
Demo.prototype.place = function(){
  this.touch.style.transform = "translate("+this.x.toFixed(1)+"px,"+this.y.toFixed(1)+"px) scale("+this.scale.toFixed(3)+")";
  this.touch.style.opacity = this.opacity.toFixed(3);
};
Demo.prototype.wait = function(ms){
  var self = this, token = this.token, end = Date.now() + ms;
  return new Promise(function(resolve, reject){
    (function check(){
      if(token !== self.token) return reject(DEMO_CANCEL);
      var left = end - Date.now();
      if(left <= 0) return resolve();
      setTimeout(check, Math.min(left, 40));
    })();
  });
};
Demo.prototype.animate = function(dur, fn){
  var self = this, token = this.token, start = null;
  return new Promise(function(resolve, reject){
    function frame(ts){
      if(token !== self.token) return reject(DEMO_CANCEL);
      if(!start) start = ts;
      var p = Math.min((ts-start)/dur, 1);
      fn(p);
      if(p < 1) requestAnimationFrame(frame); else resolve();
    }
    requestAnimationFrame(frame);
  });
};
function easeInOut(p){ return p < .5 ? 4*p*p*p : 1 - Math.pow(-2*p+2, 3)/2; }
function easeOut(p){ return 1 - Math.pow(1-p, 3); }
Demo.prototype.moveToPoint = function(tx, ty, dur){
  var self = this, x0 = this.x, y0 = this.y, o0 = this.opacity;
  var dx = tx-x0, dy = ty-y0, dist = Math.hypot(dx, dy);
  if(!dur) dur = Math.max(460, Math.min(820, 380 + dist*1.15));
  /* arco: ponto de controle perpendicular, sempre curvando pra cima */
  var px = dist ? -dy/dist : 0, py = dist ? dx/dist : -1;
  if(py > 0){ px = -px; py = -py; }
  var bend = Math.min(64, dist*.2);
  var cx = (x0+tx)/2 + px*bend, cy = (y0+ty)/2 + py*bend;
  return this.animate(dur, function(p){
    var e = easeInOut(p), q = 1-e;
    self.x = q*q*x0 + 2*q*e*cx + e*e*tx;
    self.y = q*q*y0 + 2*q*e*cy + e*e*ty;
    self.opacity = o0 + (1-o0) * Math.min(1, p*3.2);
    self.place();
  });
};
Demo.prototype.moveTo = function(el){
  var pr = this.surface.getBoundingClientRect(), r = el.getBoundingClientRect();
  return this.moveToPoint(r.left - pr.left + r.width/2, r.top - pr.top + r.height/2);
};
Demo.prototype.fadeOut = function(){
  var self = this, o0 = this.opacity;
  return this.animate(300, function(p){ self.opacity = o0*(1-p); self.place(); });
};
Demo.prototype.scaleTo = function(target, dur){
  var self = this, s0 = this.scale;
  return this.animate(dur, function(p){
    self.scale = s0 + (target-s0) * easeOut(p); self.place();
  });
};
Demo.prototype.tap = async function(el, action, opts){
  opts = opts || {};
  await this.moveTo(el);
  await this.wait(95); /* antecipação sobre o alvo */
  el.classList.add("demo-press");
  var ripple = document.createElement("span");
  ripple.className = "touch-ripple"; ripple.setAttribute("aria-hidden","true");
  ripple.style.left = this.x+"px"; ripple.style.top = this.y+"px";
  this.surface.appendChild(ripple);
  setTimeout(function(){ ripple.remove(); }, 680);
  await this.scaleTo(.74, 110);
  if(action) action();
  if(opts.react) reactMascot($(".win-mascot .mascot, .peek .mascot, .scr-head .mascot", this.surface));
  el.classList.remove("demo-press");
  await this.scaleTo(1.05, 150);
  await this.scaleTo(1, 110);
  if(opts.drift !== false){
    var w = this.surface.clientWidth, h = this.surface.clientHeight;
    var tx = Math.max(34, Math.min(w-34, this.x + (this.x > w/2 ? -56 : 56)));
    var ty = Math.max(40, Math.min(h-40, this.y + (this.y > h-150 ? -46 : 44)));
    await this.moveToPoint(tx, ty, 360);
  }
};
Demo.prototype.typeInto = async function(input, text){
  var form = input.closest("form");
  if(form) form.classList.add("typing");
  input.value = "";
  for(var i=0;i<text.length;i++){
    input.value += text[i];
    await this.wait(30 + (i%3)*13);
  }
  await this.wait(240);
  if(form) form.classList.remove("typing");
};
Demo.prototype.typeAppend = async function(el, suffix){
  for(var i=0;i<suffix.length;i++){
    el.value += suffix[i];
    await this.wait(32 + (i%3)*13);
  }
  await this.wait(260);
};
Demo.prototype.stop = function(){
  this.token++;
  this.opacity = 0; this.scale = 1; this.place();
  $all(".demo-press", this.surface).forEach(function(el){ el.classList.remove("demo-press"); });
};
Demo.prototype.maybeStart = function(){
  if(reduced || this.broken || this.running || !this.visible || document.hidden) return;
  if(Date.now() < this.holdUntil) return;
  this.run();
};
Demo.prototype.run = async function(){
  this.running = true;
  var self = this;
  try{
    while(this.visible && !document.hidden && Date.now() >= this.holdUntil){
      await this.reset();
      await this.sequence(this);
      this.first = false;
      await this.fadeOut();
      await this.wait(650);
    }
  }catch(e){
    if(e !== DEMO_CANCEL){ this.broken = true; console.error(e); }
  }finally{
    this.running = false;
    if(!this.broken && this.visible && !document.hidden && Date.now() >= this.holdUntil){
      setTimeout(function(){ self.maybeStart(); }, 90);
    }
  }
};

/* coreografia de cada seção: gesto, transição, resultado, quietude */
async function heroSeq(d){
  await d.wait(d.first ? 1000 : 450);
  var idx = (sceneIdx + 1) % scenes.length, sc = scenes[idx];
  /* sincronia: título, bolha de assunto e conversa trocam juntos, no envio.
     Antes disso a cena atual continua inteira na tela. */
  $all("#heroSuggest button").forEach(function(b){
    b.classList.toggle("demo-hot", b.getAttribute("data-ask") === sc.ask);
  });
  await d.tap($('[data-topic="'+idx+'"]'), null, {react:true});
  var input = $("#heroInput");
  await d.tap(input, null, {drift:false});
  await d.fadeOut();
  await d.typeInto(input, sc.ask);
  await d.tap($(".composer .send"), function(){
    sceneIdx = idx; setRotator(idx);
    input.value = "";
    $all("#heroSuggest button").forEach(function(b){ b.classList.remove("demo-hot"); });
    heroChat.innerHTML = '<div class="bubble">'+esc(sc.ask)+'</div>'
      + '<div class="thinking"><span class="dots"><i></i><i></i><i></i></span>Vito está preparando…</div>';
  });
  await d.wait(820);
  heroChat.innerHTML = sceneHTML(sc);
  await d.wait(2700);
}
async function planosSeq(d){
  await d.wait(650);
  await d.tap($('.vote-opt[data-vote="praia"]'), function(){ demoGroupVote(); }, {react:true});
  await d.wait(1500);
  var treino = $("#treinoStatus").closest(".row");
  await d.tap(treino, function(){ $("#treinoStatus").classList.add("show"); });
  await d.wait(2300);
}
async function rotinasSeq(d){
  await d.wait(650);
  var monitor = $('.toggle[aria-label="Caçador de ofertas"]');
  await d.tap(monitor, function(){ setToggle(monitor, true); }, {react:true});
  await d.wait(1100);
  if($all("#routineList .row").length <= 4){
    var input = $("#routineInput");
    await d.tap(input, null, {drift:false});
    await d.fadeOut();
    await d.typeInto(input, "me lembra de beber água");
    await d.tap($(".new-routine .add"), function(){
      createRoutine("Beber água", "Criada agora · o Vito acompanha por você", true);
      input.value = "";
    }, {react:true});
  }
  await d.wait(2400);
}
async function financasSeq(d){
  await d.wait(160);
  countRecap(true); /* recap conta e orçamento cresce em onda */
  await d.wait(1750);
  await d.tap(finTab("cartoes"), function(){ selectPane(finTab("cartoes")); });
  await d.wait(1700);
  await d.tap(finTab("extrato"), function(){ selectPane(finTab("extrato")); });
  await d.wait(850);
  await d.tap($('.fchip[data-filter="saida"]'), function(){ setFilter("saida"); });
  await d.wait(1700);
  await d.tap(finTab("metas"), function(){ selectPane(finTab("metas")); }, {react:true});
  await d.wait(2000);
  await d.tap(finTab("geral"), function(){ selectPane(finTab("geral"), false); });
  await d.wait(750);
  await d.tap(finEye, function(){ setEye(true); });
  await d.wait(1350);
  await d.tap(finEye, function(){ setEye(false); });
  await d.wait(650);
  await d.tap($("#finSync"), function(){ syncFin(true); });
  await d.wait(1800);
}
async function confirmacaoSeq(d){
  await d.wait(800);
  await d.tap($("#confirmEdit"), function(){ startEdit(false); });
  await d.wait(380);
  var ta = $("#draftEdit");
  ta.value = "Oi! Chego às 19h";
  await d.fadeOut();
  await d.typeAppend(ta, ", levo o carregador.");
  await d.tap($("#confirmEdit"), function(){ saveEdit(true); });
  await d.wait(950);
  await d.tap($("#confirmSend"), function(){ sendDraft(true); }, {react:true});
  await d.wait(2600);
}
async function voceSeq(d){
  await d.wait(700);
  var gmail = $all("#connList .conn-row")[1], btn = $("button", gmail);
  await d.tap(btn, function(){
    setConn(gmail, true, true);
    $("#histSmall").textContent = "Gmail desconectado · agora";
  });
  await d.wait(1900);
  await d.tap(btn, function(){
    setConn(gmail, false, true);
    $("#histSmall").textContent = "Gmail reconectado · agora";
  }, {react:true});
  await d.wait(1100);
  await d.tap($("#histSmall").closest(".row"), null);
  await d.wait(1700);
}
var demos = [];
function registerDemo(selector, sequence, reset){
  var surface = $(selector);
  if(!surface || reduced) return;
  demos.push(new Demo(surface, sequence, reset));
}
registerDemo(".hero .window", heroSeq, function(){
  $("#heroInput").value = "";
  $all("#heroSuggest button").forEach(function(b){ b.classList.remove("demo-hot"); });
});
registerDemo("#planos .surface", planosSeq, resetVote);
registerDemo("#rotinas .surface", rotinasSeq, resetRoutines);
registerDemo("#financas .surface", financasSeq, resetFin);
registerDemo("#confirmacao .surface", confirmacaoSeq, resetConfirm);
registerDemo("#voce .surface", voceSeq, resetConns);
if(demos.length && "IntersectionObserver" in window){
  var demoIO = new IntersectionObserver(function(entries){
    entries.forEach(function(en){
      demos.forEach(function(d){
        if(d.surface !== en.target) return;
        d.visible = en.isIntersecting;
        if(en.isIntersecting) d.maybeStart(); else d.stop();
      });
    });
  }, {threshold:.3});
  demos.forEach(function(d){ demoIO.observe(d.surface); });
  document.addEventListener("visibilitychange", function(){
    demos.forEach(function(d){ if(document.hidden) d.stop(); else d.maybeStart(); });
  });
}

/* revelação ao rolar + count-up quando Finanças entra */
if("IntersectionObserver" in window && !reduced){
  var io = new IntersectionObserver(function(entries){
    entries.forEach(function(en){
      if(en.isIntersecting){
        en.target.classList.add("in");
        setTimeout(function(){ en.target.classList.add("settled"); }, 980);
        if(en.target.closest("#financas")) countRecap();
        io.unobserve(en.target);
      }
    });
  }, {threshold:.08, rootMargin:"0px 0px 12% 0px"});
  $all("[data-reveal]").forEach(function(el){ io.observe(el); });
} else {
  $all("[data-reveal]").forEach(function(el){ el.classList.add("in"); });
  countRecap();
}
/* ===== vida: olhos que seguem, cutucão, ambiente, scroll contínuo ===== */
var followSvgs = $all(".mascot.follow");
function reactMascot(svg){
  if(!svg || reduced) return;
  svg.classList.remove("react","poke");
  void svg.getBoundingClientRect();
  svg.classList.add("react","poke");
  setTimeout(function(){ svg.classList.remove("react","poke"); }, 700);
}
if(!reduced){
  /* pontos semânticos à deriva no hero */
  var amb = $("#ambient"), ambColors = ["var(--blue)","var(--pink)","var(--green)","var(--amber)","var(--violet)"];
  for(var i=0;i<16;i++){
    var dot = document.createElement("i"), size = 5 + (i%4)*3;
    dot.style.width = dot.style.height = size+"px";
    dot.style.left = (4 + (i*61)%92)+"%";
    dot.style.top = (8 + (i*37)%78)+"%";
    dot.style.background = ambColors[i%ambColors.length];
    dot.style.setProperty("--dx", ((i%5)-2)*16+"px");
    dot.style.setProperty("--dy", (-14-(i%4)*9)+"px");
    dot.style.animationDelay = (i*.45)+"s";
    amb.appendChild(dot);
  }
  /* olhos seguem o ponteiro/dedo, com inércia; piscam sozinhos */
  var eyeTarget={x:0,y:0}, eyeNow={x:0,y:0}, eyeRaf=null;
  function eyeLoop(){
    eyeNow.x += (eyeTarget.x-eyeNow.x)*.14;
    eyeNow.y += (eyeTarget.y-eyeNow.y)*.14;
    followSvgs.forEach(function(svg){
      svg.style.setProperty("--ex", eyeNow.x.toFixed(2)+"px");
      svg.style.setProperty("--ey", eyeNow.y.toFixed(2)+"px");
    });
    if(Math.abs(eyeTarget.x-eyeNow.x)>.05 || Math.abs(eyeTarget.y-eyeNow.y)>.05){
      eyeRaf = requestAnimationFrame(eyeLoop);
    } else eyeRaf = null;
  }
  window.addEventListener("pointermove", function(e){
    eyeTarget.x = ((e.clientX/window.innerWidth)-.5)*28;
    eyeTarget.y = ((e.clientY/window.innerHeight)-.5)*20;
    if(!eyeRaf) eyeRaf = requestAnimationFrame(eyeLoop);
  }, {passive:true});
  (function blink(){
    setTimeout(function(){
      followSvgs.forEach(function(svg){ svg.style.setProperty("--blink",".12"); });
      setTimeout(function(){
        followSvgs.forEach(function(svg){ svg.style.setProperty("--blink","1"); });
        blink();
      }, 130);
    }, 2600 + Math.random()*2600);
  })();
  /* scroll contínuo e reversível: tela e texto em profundidades distintas */
  var layers = $all("[data-reveal]").map(function(el){
    return {el:el, now:0, amp: el.getAttribute("data-reveal")==="scene" ? 20 : 9,
            rot: el.getAttribute("data-reveal")==="scene" ? .55 : 0};
  });
  var scrollRaf = null;
  function scrollLoop(){
    var vh = window.innerHeight, moving = false;
    layers.forEach(function(L){
      var r = L.el.getBoundingClientRect();
      if(r.top < vh*.96 && !L.el.classList.contains("in")){
        L.el.classList.add("in");
        (function(el){ setTimeout(function(){ el.classList.add("settled"); }, 980); })(L.el);
        if(L.el.closest("#financas")) countRecap();
      }
      if(!L.el.classList.contains("settled")) return;
      if(r.bottom < -80 || r.top > vh+80) return;
      var p = ((r.top + r.height/2) - vh/2) / vh; /* -1..1 no centro */
      p = Math.max(-1, Math.min(1, p));
      var target = -p * L.amp;
      L.now += (target - L.now) * .12;
      if(Math.abs(target-L.now) > .08) moving = true;
      L.el.style.setProperty("--py", L.now.toFixed(2)+"px");
      if(L.rot) L.el.style.setProperty("--pr", (-p*L.rot).toFixed(3)+"deg");
    });
    scrollRaf = moving ? requestAnimationFrame(scrollLoop) : null;
  }
  function kickScroll(){ if(!scrollRaf) scrollRaf = requestAnimationFrame(scrollLoop); }
  window.addEventListener("scroll", kickScroll, {passive:true});
  window.addEventListener("resize", kickScroll);
  kickScroll();
}
/* nav marca onde você está */
if("IntersectionObserver" in window){
  var navIO = new IntersectionObserver(function(entries){
    entries.forEach(function(en){
      if(!en.isIntersecting) return;
      $all(".top nav a:not(.btn)").forEach(function(a){
        a.classList.toggle("here", a.getAttribute("href") === "#"+en.target.id);
      });
    });
  }, {rootMargin:"-38% 0px -52% 0px"});
  ["planos","rotinas","financas","voce"].forEach(function(id){
    var s = document.getElementById(id); if(s) navIO.observe(s);
  });
}
/* o Vito do hero comenta cada cena e responde ao cutucão */
var peek = $("#peek"), peekSay = $("#peekSay"), peekTimer = null;
function peekSpeak(text){
  peekSay.textContent = text;
  peek.classList.add("speaking");
  clearTimeout(peekTimer);
  peekTimer = setTimeout(function(){ peek.classList.remove("speaking"); }, 2800);
}
if("MutationObserver" in window){
  new MutationObserver(function(){
    var reply = $(".reply", heroChat);
    if(reply) peekSpeak(reply.textContent);
    reactMascot($(".mascot", peek));
    var pv = $(".proof .val", heroChat);
    if(pv && !pv.getAttribute("data-counted")){
      var num = parseFloat(pv.textContent.replace(/[^0-9]/g,""));
      if(isFinite(num) && num > 0){
        pv.setAttribute("data-count", num);
        pv.setAttribute("data-fmt", "br0");
        var prefix = pv.textContent.replace(/[0-9.]+\s*$/, "");
        pv.textContent = prefix;
        var span = document.createElement("span");
        span.setAttribute("data-count", num); span.setAttribute("data-fmt", "br0");
        span.textContent = fmtCount(num, "br0");
        pv.appendChild(span);
        animateCount(span);
      }
    }
  }).observe(heroChat, {childList:true});
}
var peekPhrases = ["Oi! Pede alguma coisa.","Eu preparo, você aprova.","Agenda, e-mail, finanças… manda.","Cutucou, eu acordo."];
var peekIdx = 0;
peek.addEventListener("click", function(){
  reactMascot($(".mascot", peek));
  peekSpeak(peekPhrases[peekIdx++ % peekPhrases.length]);
});
/* palco do footer: frases, cutucão e festa contida nas cores do Vito */
var stageSay = $("#stageSay"), stageMascot = $("#stageMascot");
var stagePhrases = ["Eu preparo, você aprova. Simples assim.","Seu resumo chega às 7h30, sem você pedir de novo.","Fatura fechando amanhã? Eu aviso antes.","Desconectou, acabou o acesso. Você manda."];
var stageIdx = 0;
function burst(host){
  if(reduced) return;
  var colors = ["#1D6FE0","#C2185B","#0B7A43","#E8930C","#6D28D9"];
  var wrap = document.createElement("span");
  wrap.className = "burst"; wrap.setAttribute("aria-hidden","true");
  host.appendChild(wrap);
  for(var i=0;i<18;i++){
    var p = document.createElement("i");
    p.style.background = colors[i%colors.length];
    p.style.left = "50%"; p.style.top = "42%";
    wrap.appendChild(p);
    var ang = (i/18)*Math.PI*2, dist = 90 + (i%5)*26;
    p.animate([
      {transform:"translate(-50%,-50%) scale(1)", opacity:1},
      {transform:"translate(calc(-50% + "+(Math.cos(ang)*dist).toFixed(0)+"px), calc(-50% + "+(Math.sin(ang)*dist*.72).toFixed(0)+"px)) scale(.3)", opacity:0}
    ], {duration:720+(i%4)*90, easing:"cubic-bezier(.2,1.2,.3,1)"});
  }
  setTimeout(function(){ wrap.remove(); }, 1150);
}
stageMascot.addEventListener("click", function(){
  reactMascot($(".mascot", stageMascot));
  burst(stageMascot);
  stageIdx = (stageIdx+1) % stagePhrases.length;
  stageSay.textContent = stagePhrases[stageIdx];
  stageSay.classList.remove("swap"); void stageSay.offsetWidth; stageSay.classList.add("swap");
});
/* ações dentro das janelas e cenas fazem o Vito dali reagir */
$all(".vote-opt, #routineList .toggle, #confirmSend, .conn-row .revoke, .fin-tabs button").forEach(function(el){
  el.addEventListener("click", function(){
    var surface = el.closest(".surface");
    if(surface) reactMascot($(".win-mascot .mascot, .scr-head .mascot", surface));
  });
});

/* ===== camada criativa: cena por seção (estudo 2026-12-27) ===== */
/* chips de prova do hero pedem a cena de verdade */
$all("[data-ask-chip]").forEach(function(chip){
  chip.addEventListener("click", function(){ askHero(chip.getAttribute("data-ask-chip")); });
});
/* órbita das rotinas liga/desliga a rotina real */
$all(".orbit-chip").forEach(function(chip){
  chip.addEventListener("click", function(){
    var t = $('.toggle[aria-label="'+chip.getAttribute("data-routine")+'"]');
    if(t) setToggle(t, t.getAttribute("aria-checked") !== "true");
  });
});
/* scrub da projeção: curva, guia, ponto e número seguem o dedo */
(function(){
  var range = $("#scrubRange"); if(!range) return;
  var path = $("#scrubPath"), dot = $("#scrubDot"), halo = $("#scrubHalo"),
      guide = $("#scrubGuide"), tip = $("#scrubTip"), val = $("#scrubVal");
  var pts = $all(".scrub-pt"), bars = $all(".scrub-bar"), monthLabels = $all(".scrub-months text");
  var MN = ["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
  var nowM = new Date().getMonth();
  var months = [0,1,2,3].map(function(k,i){ return [MN[(nowM+k)%12], [2.8,3.4,4.1,4.9][i]]; });
  function paint(){
    var t = range.value/100, len = path.getTotalLength(), pt = path.getPointAtLength(len*t);
    dot.setAttribute("cx", pt.x.toFixed(1)); dot.setAttribute("cy", pt.y.toFixed(1));
    halo.setAttribute("cx", pt.x.toFixed(1)); halo.setAttribute("cy", pt.y.toFixed(1));
    guide.setAttribute("x1", pt.x.toFixed(1)); guide.setAttribute("x2", pt.x.toFixed(1));
    guide.setAttribute("y1", pt.y.toFixed(1));
    var seg = Math.min(2, Math.floor(t*3)), local = t*3-seg;
    var v = months[seg][1] + (months[seg+1][1]-months[seg][1])*local;
    var name = months[Math.round(t*3)][0];
    var label = name+" · R$ "+v.toFixed(2).replace(".",",")+" mil";
    val.textContent = label;
    range.setAttribute("aria-valuetext", name+", "+v.toFixed(1).replace(".",",")+" mil reais");
    range.style.setProperty("--p", range.value+"%");
    var near = Math.round(t*3);
    pts.forEach(function(p,i){
      p.classList.toggle("on", i===near);
      p.setAttribute("r", i===near ? "5" : "3.5");
    });
    if (bars.length) bars.forEach(function(b,i){ b.classList.toggle("on", i===near); });
    monthLabels.forEach(function(m,i){ m.classList.toggle("on", i===near); });
    var leftPct = Math.max(31, Math.min(82, pt.x/360*100));
    tip.style.left = leftPct+"%";
    tip.style.top = (pt.y/184*100)+"%";
  }
  var touched = false, sweepRaf = null;
  range.addEventListener("input", function(){ touched = true; paint(); });
  range.addEventListener("pointerdown", function(){
    touched = true;
    if(sweepRaf) cancelAnimationFrame(sweepRaf);
  });
  paint();
  /* ao entrar na tela, o scrub varre a curva uma vez e pousa em março */
  if(!reduced && "IntersectionObserver" in window){
    var scrubIO = new IntersectionObserver(function(entries){
      entries.forEach(function(en){
        if(!en.isIntersecting || touched) return;
        scrubIO.disconnect();
        var start = null, dur = 1750;
        range.value = 0; paint();
        function step(ts){
          if(touched) return;
          if(!start) start = ts;
          var p = Math.min((ts-start)/dur, 1);
          var e = p < .5 ? 4*p*p*p : 1 - Math.pow(-2*p+2, 3)/2;
          range.value = Math.round(e*100);
          paint();
          if(p < 1) sweepRaf = requestAnimationFrame(step);
        }
        sweepRaf = requestAnimationFrame(step);
      });
    }, {threshold:.45});
    scrubIO.observe($("#finScrub"));
  }
})();

/* integrações: filtro por grupo, explicação expande no próprio card, entrada em cascata */
(function(){
  var grid = $("#intGrid"); if(!grid) return;
  var tiles = $all(".app-tile", grid);
  tiles.forEach(function(tile,i){
    tile.style.setProperty("--d", Math.min(i,26)*28 + "ms");
  });
  grid.classList.add("in");
  function toggle(tile){
    var willOpen = !tile.classList.contains("open");
    tiles.forEach(function(t){
      t.classList.remove("open");
      t.setAttribute("aria-expanded","false");
    });
    if(willOpen){
      tile.classList.add("open");
      tile.setAttribute("aria-expanded","true");
    }
  }
  tiles.forEach(function(tile){
    tile.addEventListener("click", function(){ toggle(tile); });
  });
  var search = $("#intSearch"), clearBtn = $("#intSearchClear"),
      countEl = $("#intSearchCount"), emptyEl = $("#intEmpty");
  function norm(t){ return (t||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,""); }
  var prevGroupBtn = null;
  function applySearch(){
    var q = norm(search.value.trim());
    clearBtn.hidden = !q;
    if(!q){
      countEl.textContent = "";
      emptyEl.hidden = true;
      var back = prevGroupBtn || $("[data-filter-group].on");
      prevGroupBtn = null;
      if(back) back.click();
      return;
    }
    if(!prevGroupBtn) prevGroupBtn = $("[data-filter-group].on");
    $all("[data-filter-group]").forEach(function(b){
      var isAll = b.getAttribute("data-filter-group")==="todos";
      b.classList.toggle("on", isAll);
      b.setAttribute("aria-pressed", isAll ? "true" : "false");
    });
    var shown = 0;
    tiles.forEach(function(tile){
      var hay = norm(tile.getAttribute("data-app")+" "+tile.getAttribute("data-purpose")+" "+tile.getAttribute("data-group-label"));
      var show = hay.indexOf(q) > -1;
      tile.hidden = !show;
      if(show){ tile.style.setProperty("--d", Math.min(shown,26)*28 + "ms"); shown++; }
    });
    countEl.textContent = shown ? shown + (shown===1 ? " app" : " apps") : "";
    emptyEl.hidden = shown > 0;
    grid.classList.remove("in");
    requestAnimationFrame(function(){ requestAnimationFrame(function(){ grid.classList.add("in"); }); });
  }
  if(search){
    search.addEventListener("input", applySearch);
    clearBtn.addEventListener("click", function(){ search.value=""; applySearch(); search.focus(); });
  }
  $all("[data-filter-group]").forEach(function(btn){
    btn.addEventListener("click", function(){
      if(search && search.value){ search.value=""; clearBtn.hidden=true; countEl.textContent=""; emptyEl.hidden=true; prevGroupBtn=null; }
      var group = btn.getAttribute("data-filter-group");
      $all("[data-filter-group]").forEach(function(b){
        var on = b===btn;
        b.classList.toggle("on", on);
        b.setAttribute("aria-pressed", on ? "true" : "false");
      });
      var shown = 0;
      tiles.forEach(function(tile){
        var show = group==="todos" || tile.getAttribute("data-group")===group;
        tile.hidden = !show;
        if(show){
          tile.style.setProperty("--d", Math.min(shown,26)*28 + "ms");
          shown++;
        }
      });
      grid.classList.remove("in");
      requestAnimationFrame(function(){ requestAnimationFrame(function(){
        grid.classList.add("in");
      }); });
    });
  });
})();

if(!reduced){
  /* janela do hero respira com o ponteiro, com volta em spring */
  var scene = $("#heroScene"), heroSurface = $(".window", scene), tiltRaf = null, tx=0, ty=0, cx=0, cy=0;
  setTimeout(function(){ heroSurface.style.animation = "none"; }, 1500);
  function tiltLoop(){
    cx += (tx-cx)*.1; cy += (ty-cy)*.1;
    heroSurface.style.transform = "rotateY("+cx.toFixed(2)+"deg) rotateX("+cy.toFixed(2)+"deg)";
    if(Math.abs(tx-cx)>.02 || Math.abs(ty-cy)>.02) tiltRaf = requestAnimationFrame(tiltLoop);
    else tiltRaf = null;
  }
  scene.addEventListener("pointermove", function(e){
    if(e.pointerType !== "mouse") return;
    var r = scene.getBoundingClientRect();
    tx = ((e.clientX-r.left)/r.width-.5)*3.2;
    ty = -((e.clientY-r.top)/r.height-.5)*2.2;
    if(!tiltRaf) tiltRaf = requestAnimationFrame(tiltLoop);
  });
  scene.addEventListener("pointerleave", function(){
    tx = 0; ty = 0;
    if(!tiltRaf) tiltRaf = requestAnimationFrame(tiltLoop);
  });
  /* botões magnéticos */
  $all(".btn-lg").forEach(function(btn){
    btn.addEventListener("pointermove", function(e){
      if(e.pointerType !== "mouse") return;
      var r = btn.getBoundingClientRect();
      var dx = (e.clientX-(r.left+r.width/2))*.22, dy = (e.clientY-(r.top+r.height/2))*.32;
      btn.style.transform = "translate("+dx.toFixed(1)+"px,"+dy.toFixed(1)+"px)";
    });
    btn.addEventListener("pointerleave", function(){ btn.style.transform = ""; });
  });
  /* títulos revelando palavra a palavra + palavras-cenário + stacking do dia:
     um loop só, progresso reversível ligado ao scroll */
  var heads = $all(".beat-copy h2").map(function(h){
    var words = h.textContent.trim().split(/\s+/);
    h.setAttribute("aria-label", h.textContent.trim());
    h.innerHTML = words.map(function(w){ return '<span class="w" aria-hidden="true">'+esc(w)+'</span>'; }).join(" ");
    return {el:h, words:$all(".w", h)};
  });
  var bgWords = $all("[data-bgword]");
  var stackCards = $all("[data-stack]");
  stackCards.forEach(function(card,i){ card.style.top = (92+i*15)+"px"; });
  var creativeRaf = null;
  function creativeLoop(){
    creativeRaf = null;
    var vh = window.innerHeight;
    heads.forEach(function(H){
      var r = H.el.getBoundingClientRect();
      if(r.bottom < 0 || r.top > vh) return;
      var p = (vh*.94-r.top)/(vh*.34);
      p = Math.max(0, Math.min(1, p));
      var lit = Math.round(p*H.words.length);
      H.words.forEach(function(w,i){ w.style.opacity = i<lit ? "1" : ".3"; });
    });
    bgWords.forEach(function(w){
      var r = w.parentElement.getBoundingClientRect();
      if(r.bottom < 0 || r.top > vh) return;
      var p = ((r.top+r.height/2)-vh/2)/vh;
      w.style.transform = "translateX("+(p*-46).toFixed(1)+"px)";
    });
    stackCards.forEach(function(card,i){
      var next = stackCards[i+1]; if(!next) return;
      var r = card.getBoundingClientRect(), nr = next.getBoundingClientRect();
      var cover = Math.max(0, Math.min(1, (r.bottom-nr.top)/Math.max(1,r.height)));
      card.style.transform = "scale("+(1-cover*.055).toFixed(3)+")";
      card.style.filter = "brightness("+(1-cover*.1).toFixed(3)+")";
    });
  }
  function kickCreative(){ if(!creativeRaf) creativeRaf = requestAnimationFrame(creativeLoop); }
  window.addEventListener("scroll", kickCreative, {passive:true});
  window.addEventListener("resize", kickCreative);
  kickCreative();
  /* mascote do palco arrastável, volta com spring.pop */
  var drag = null, draggedAt = 0;
  stageMascot.addEventListener("pointerdown", function(e){
    drag = {x:e.clientX, y:e.clientY, moved:false};
    stageMascot.style.transition = "none";
    stageMascot.setPointerCapture(e.pointerId);
  });
  stageMascot.addEventListener("pointermove", function(e){
    if(!drag) return;
    var dx = e.clientX-drag.x, dy = e.clientY-drag.y;
    if(Math.hypot(dx,dy) > 7) drag.moved = true;
    var cap = 130, d = Math.hypot(dx,dy);
    if(d > cap){ dx *= cap/d; dy *= cap/d; }
    stageMascot.style.transform = "translate("+dx.toFixed(1)+"px,"+dy.toFixed(1)+"px) rotate("+(dx*.045).toFixed(2)+"deg)";
  });
  function endDrag(){
    if(!drag) return;
    if(drag.moved) draggedAt = Date.now();
    drag = null;
    stageMascot.style.transition = "transform .72s cubic-bezier(.2,1.42,.32,1)";
    stageMascot.style.transform = "";
    setTimeout(function(){ stageMascot.style.transition = ""; }, 760);
  }
  stageMascot.addEventListener("pointerup", endDrag);
  stageMascot.addEventListener("pointercancel", endDrag);
  stageMascot.addEventListener("click", function(e){
    if(Date.now()-draggedAt < 260) e.stopImmediatePropagation();
  }, true);
}
})();
