(function(){
"use strict";
var reduced=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
function $(s,c){return (c||document).querySelector(s)}
function $all(s,c){return Array.prototype.slice.call((c||document).querySelectorAll(s))}

/* fio de progresso de leitura da landing (scaleX, sem layout) */
var bar=document.createElement("div");bar.className="read-progress";bar.setAttribute("aria-hidden","true");
document.body.appendChild(bar);
var ticking=false;
function paintProgress(){
 ticking=false;
 var app=$("#appView"),login=$("#loginView");
 if((app&&!app.hidden)||(login&&!login.hidden)){bar.style.transform="scaleX(0)";return}
 var max=document.documentElement.scrollHeight-window.innerHeight;
 var p=max>0?Math.min(1,Math.max(0,window.scrollY/max)):0;
 bar.style.transform="scaleX("+p+")";
}
window.addEventListener("scroll",function(){
 if(!ticking){ticking=true;requestAnimationFrame(paintProgress)}
},{passive:true});
window.addEventListener("resize",paintProgress);
window.addEventListener("hashchange",function(){setTimeout(paintProgress,60)});
paintProgress();

/* ambiente pausa com a aba oculta: fluidez e bateria */
document.addEventListener("visibilitychange",function(){
 document.body.classList.toggle("tab-hidden",document.hidden);
});

/* ícones de integração: decodificação fora do caminho crítico */
$all(".app-icon img,#dskIntGrid img").forEach(function(img){
 img.decoding="async";if(!img.hasAttribute("loading"))img.loading="lazy";
});

/* login: aviso de Caps Lock na senha */
var pass=$("#lgPass");
if(pass){
 var caps=document.createElement("p");caps.className="lg-caps";caps.setAttribute("role","status");
 caps.textContent="Caps Lock ligado — a senha diferencia maiúsculas.";
 var field=$("#lgPassField");if(field)field.appendChild(caps);
 function checkCaps(e){
  var on=e.getModifierState&&e.getModifierState("CapsLock");
  caps.classList.toggle("on",!!on);
 }
 pass.addEventListener("keydown",checkCaps);
 pass.addEventListener("keyup",checkCaps);
 pass.addEventListener("blur",function(){caps.classList.remove("on")});
}

/* desktop: toast anunciado, paleta segue o mouse, "/" foca o compositor */
var dskToast=$("#dskToast");
if(dskToast){dskToast.setAttribute("role","status");dskToast.setAttribute("aria-live","polite")}
var palList=$("#paletteList");
if(palList){
 palList.addEventListener("mouseover",function(e){
  var b=e.target.closest("[data-pal]");if(!b||b.classList.contains("sel"))return;
  $all("[data-pal]",palList).forEach(function(x){x.classList.toggle("sel",x===b)});
 });
}
document.addEventListener("keydown",function(e){
 var app=$("#appView");if(!app||app.hidden)return;
 if(e.key!=="/"||e.metaKey||e.ctrlKey||e.altKey)return;
 var t=e.target,tag=t&&t.tagName;
 if(tag==="INPUT"||tag==="TEXTAREA"||(t&&t.isContentEditable))return;
 var input=$("#composerInput");
 if(input){e.preventDefault();input.focus()}
});

/* "Copiar link" copia de verdade quando o navegador permite */
document.addEventListener("click",function(e){
 var b=e.target.closest("[data-toast]");if(!b)return;
 var msg=b.getAttribute("data-toast")||"";
 if(msg.indexOf("Link copiado:")!==0)return;
 var link=msg.replace("Link copiado:","").trim();
 if(navigator.clipboard&&navigator.clipboard.writeText){
  navigator.clipboard.writeText("https://"+link).catch(function(){});
 }
});

/* scrub da projeção: valor anunciado para leitor de tela */
var range=$("#scrubRange"),val=$("#scrubVal");
if(range&&val){
 var sync=function(){range.setAttribute("aria-valuetext",val.textContent)};
 range.addEventListener("input",sync);sync();
}

/* datas vivas: nada congelado em 27 de dezembro — tudo a partir de hoje */
(function(){
 var MN=["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
 var MA=["jan","fev","mar","abr","mai","jun","jul","ago","set","out","nov","dez"];
 var WD=["domingo","segunda","terça","quarta","quinta","sexta","sábado"];
 var now=new Date(), m=now.getMonth();
 function cap(t){return t.charAt(0).toUpperCase()+t.slice(1)}
 function monthAt(k){return MN[(m+k)%12+ (m+k<0?12:0)]}
 function abbrAt(k){return MA[((m+k)%12+12)%12]}
 function ago(days){var d=new Date(now);d.setDate(d.getDate()-days);return d.getDate()+" de "+MA[d.getMonth()]}
 var pairs=[
  ["Domingo, 27 de dezembro", cap(WD[now.getDay()])+", "+now.getDate()+" de "+MN[m]],
  ["Dezembro até o dia 27", cap(MN[m])+" até hoje, dia "+now.getDate()],
  ["26 de dez", ago(2)],["25 de dez", ago(3)],["24 de dez", ago(4)],["23 de dez", ago(5)],
  ["05/01","05/"+String(((m+1)%12)+1).padStart(2,"0")],
  ["25/01","25/"+String(((m+1)%12)+1).padStart(2,"0")],
  ["26/01","26/"+String(((m+1)%12)+1).padStart(2,"0")],
  ["dezembro",MN[m]],["Dezembro",cap(MN[m])],
  ["março",monthAt(3)],["novembro",monthAt(-1)],["janeiro",monthAt(1)],["junho",monthAt(6)],
  ["© 2026","© "+now.getFullYear()]
 ];
 function swap(text){
  var out=text;
  pairs.forEach(function(pr,i){ out=out.split(pr[0]).join("\uE000"+i+"\uE001"); });
  pairs.forEach(function(pr,i){ out=out.split("\uE000"+i+"\uE001").join(pr[1]); });
  return out;
 }
 var walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT,{
  acceptNode:function(n){
   var par=n.parentElement;
   if(!par||par.closest("script,style,#scrubVal,#planMonth"))return NodeFilter.FILTER_REJECT;
   return NodeFilter.FILTER_ACCEPT;
  }});
 var nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);
 nodes.forEach(function(n){var v=swap(n.nodeValue);if(v!==n.nodeValue)n.nodeValue=v});
 $all("[aria-label]").forEach(function(el){
  var v=swap(el.getAttribute("aria-label"));
  if(v!==el.getAttribute("aria-label"))el.setAttribute("aria-label",v);
 });
 /* meses abreviados do gráfico e das colunas de projeção */
 $all(".scrub-months text").forEach(function(t,i){t.textContent=abbrAt(i)});
 $all(".proj-col .pm").forEach(function(t,i){t.textContent=abbrAt(i)});
 var scrubLabel=document.querySelector('label[for="scrubRange"]');
 if(scrubLabel)scrubLabel.textContent="Arrastar a projeção de "+MN[m]+" a "+monthAt(3);
})();
})();

/* Legal dialog handler (termos / privacidade) */
(function(){
  var LEGAL = {
    termos:{t:"Termos de Uso",b:"<p>O Vito é seu assistente pessoal: ele organiza agenda, e-mails, finanças e rotinas a partir das contas que você conecta, sempre com a sua autorização.</p><p>Nada é enviado, pago ou alterado sem o seu ok. Você pode desconectar qualquer integração e apagar seus dados quando quiser.</p><p>Uso a partir de 13 anos.</p>"},
    privacidade:{t:"Política de Privacidade",b:"<p>Seus dados são seus. O Vito lê apenas o que você conectar — Google Agenda, Gmail, WhatsApp e outros apps só são ativados mediante sua autorização e podem ser desconectados a qualquer momento.</p><p>Finanças vêm do seu banco pelo Open Finance em modo de leitura: o Vito não edita cartão nem movimenta dinheiro.</p>"}
  };
  var dlg = null;
  function ensureDialog(){
    if(dlg) return dlg;
    dlg = document.createElement("dialog");
    dlg.className = "vito-legal-dialog";
    dlg.setAttribute("aria-modal", "true");
    dlg.innerHTML = '<h2 data-legal-title></h2><div data-legal-body></div><div class="vito-legal-actions"><a href="/security">Ver página de segurança</a><button type="button" class="vito-legal-close" data-legal-close>Fechar</button></div>';
    dlg.addEventListener("click", function(e){
      if(e.target === dlg || e.target.closest("[data-legal-close]")) dlg.close();
    });
    document.body.appendChild(dlg);
    return dlg;
  }
  document.addEventListener("click", function(e){
    var btn = e.target.closest("[data-lg-dialog]");
    if(!btn) return;
    var key = btn.getAttribute("data-lg-dialog");
    var data = LEGAL[key];
    if(!data) return;
    e.preventDefault();
    var d = ensureDialog();
    d.querySelector("[data-legal-title]").textContent = data.t;
    d.querySelector("[data-legal-body]").innerHTML = data.b;
    if(typeof d.showModal === "function") d.showModal();
    else d.setAttribute("open", "");
  });
})();
