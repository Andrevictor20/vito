package spaces

import (
	"encoding/json"
	"fmt"
	"html"
	"strconv"
	"strings"
	"time"
)

const vitoSpacesMascotSVG = `<svg width="24" height="24" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M11 20C11 12.8203 16.8203 7 24 7C31.1797 7 37 12.8203 37 20V21H11V20Z" fill="#FF2A85"/><rect x="8" y="18" width="32" height="5" rx="2.5" fill="#FF2A85"/><rect x="9" y="20" width="30" height="22" rx="11" fill="#0D1322"/><rect x="13" y="25" width="22" height="10" rx="5" fill="#16213A"/><rect x="16.5" y="27.5" width="5" height="5" rx="2.5" fill="#00F5D4"/><rect x="26.5" y="27.5" width="5" height="5" rx="2.5" fill="#00F5D4"/></svg>`

const vitoLockSVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>`

var vitoAvatarPalette = []string{"#6543C4", "#C2185B", "#1D6FCE", "#0B7A3E", "#9A5B00"}

// jsonForScript serializa um valor Go como literal JS seguro (escapando <, > e &).
func jsonForScript(v any) string {
	b, err := json.Marshal(v)
	if err != nil {
		return `""`
	}
	return string(b)
}

// safeInlineJSON garante que state_json embutido em <script> não feche a tag nem injete HTML.
func safeInlineJSON(raw string) string {
	if !json.Valid([]byte(raw)) {
		return "{}"
	}
	replacer := strings.NewReplacer("<", `\u003c`, ">", `\u003e`, "&", `\u0026`)
	return replacer.Replace(raw)
}

func avatarColor(name string) string {
	sum := 0
	for _, r := range name {
		sum += int(r)
	}
	if len(vitoAvatarPalette) == 0 {
		return "#6543C4"
	}
	return vitoAvatarPalette[sum%len(vitoAvatarPalette)]
}

func avatarInitials(name string) string {
	fields := strings.Fields(strings.TrimSpace(name))
	if len(fields) == 0 {
		return "?"
	}
	first := []rune(strings.ToUpper(fields[0]))
	if len(fields) == 1 || len(first) == 0 {
		return string(first[:min(2, len(first))])
	}
	last := []rune(strings.ToUpper(fields[len(fields)-1]))
	if len(last) == 0 {
		return string(first[:min(2, len(first))])
	}
	return string(first[0]) + string(last[0])
}

func avatarSpan(name string) string {
	esc := html.EscapeString(name)
	return `<span class="avatar" style="background:` + avatarColor(name) + `" title="` + esc + `" aria-label="` + esc + `">` + html.EscapeString(avatarInitials(name)) + `</span>`
}

// buildParticipants monta a linha de avatares circulares sobrepostos, nomes e a pílula de presença.
func buildParticipants(sp *Space) (avatarsHTML, namesLabel, presenceLabel string) {
	names := make([]string, 0, len(sp.Members)+1)
	guestNames := make([]string, 0, len(sp.Members))
	for _, m := range sp.Members {
		gn := strings.TrimSpace(m.GuestName)
		if gn == "" {
			continue
		}
		names = append(names, gn)
		guestNames = append(guestNames, gn)
	}
	if len(names) == 0 {
		names = append(names, "Você")
	}
	display := make([]string, 0, len(names))
	avatars := make([]string, 0, len(names)+1)
	for _, n := range names {
		if len(avatars) >= 5 {
			break
		}
		display = append(display, html.EscapeString(n))
		avatars = append(avatars, avatarSpan(n))
	}
	namesLabel = strings.Join(display, ", ")
	if len(names) > 5 {
		namesLabel += " +" + strconv.Itoa(len(names)-5)
	}
	switch {
	case len(guestNames) == 0:
		presenceLabel = "Você está aqui agora"
	case len(guestNames) == 1:
		presenceLabel = html.EscapeString(guestNames[0]) + " está aqui agora"
	case len(guestNames) == 2:
		presenceLabel = html.EscapeString(guestNames[0]) + " e " + html.EscapeString(guestNames[1]) + " estão aqui agora"
	default:
		presenceLabel = html.EscapeString(guestNames[0]) + ", " + html.EscapeString(guestNames[1]) + " e mais " + strconv.Itoa(len(guestNames)-2) + " estão aqui agora"
	}
	avatarsHTML = strings.Join(avatars, "")
	return avatarsHTML, namesLabel, presenceLabel
}

const vitoMicroSDKScript = `<script>(function(){const pending=new Map();let seq=0;const listeners=[];window.addEventListener('message',e=>{const m=e.data||{};if(m.type==='vito:res'&&pending.has(m.id)){const fn=pending.get(m.id);pending.delete(m.id);m.error?fn.rej(new Error(m.error)):fn.res(m.data);}else if(m.type==='vito:state'){listeners.forEach(cb=>cb(m.payload));}});function call(method,payload){return new Promise((res,rej)=>{const id=++seq;pending.set(id,{res,rej});parent.postMessage({type:'vito:req',id,method,payload},'*');});}window.VitoSpace={getContext:()=>call('getContext'),getState:()=>call('getState'),subscribe:cb=>{listeners.push(cb);return()=>{const i=listeners.indexOf(cb);if(i>=0)listeners.splice(i,1);};},dispatch:op=>call('dispatch',op),askVito:prompt=>call('askVito',{prompt})};})();</script>`

// renderArtifactHostHTML entrega exclusivamente o app/artefato programado em tela cheia,
// sem barras falsas, formulários ou poluição visual (estilo Claude Artifacts / Canvas).
func renderArtifactHostHTML(sp *Space, hasGuestSession bool) string {
	escTitle := html.EscapeString(sp.Title)
	escDesc := html.EscapeString("Artefato interativo compartilhado com Vito.")
	iframeHTML := defaultInteractiveTemplate(sp)
	if strings.TrimSpace(sp.ArtifactCode) != "" {
		iframeHTML = sp.ArtifactCode
	}
	srcdoc := html.EscapeString(vitoMicroSDKScript + iframeHTML)
	guestInit := "false"
	if hasGuestSession {
		guestInit = "true"
	}
	return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">` +
		`<title>` + escTitle + ` · Vito</title>` +
		`<meta property="og:title" content="` + escTitle + `">` +
		`<meta property="og:description" content="` + escDesc + `">` +
		`<meta property="og:type" content="website">` +
		`<style>html,body{margin:0;padding:0;width:100%;height:100%;height:100dvh;overflow:hidden;background:#0a0a0a;font-family:"Geist","Inter",-apple-system,BlinkMacSystemFont,sans-serif}#frame{position:fixed;inset:0;width:100%;height:100%;border:0;display:block;background:#fff}.vito-badge{position:fixed;right:12px;bottom:12px;z-index:20;display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border-radius:999px;background:rgba(17,17,19,.72);color:rgba(255,255,255,.88);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);font-size:11.5px;font-weight:600;letter-spacing:-.01em;pointer-events:none}</style></head><body>` +
		`<iframe id="frame" sandbox="allow-scripts allow-forms" srcdoc="` + srcdoc + `" title="` + escTitle + `"></iframe>` +
		`<div class="vito-badge" aria-hidden="true"><span>Vito</span></div>` +
		`<script>` +
		`const slug=` + jsonForScript(sp.Slug) + `;let hasSession=` + guestInit + `;` +
		`let state={version:` + fmt.Sprintf("%d", sp.StateVersion) + `,data:` + safeInlineJSON(sp.StateJSON) + `};` +
		`const frame=document.getElementById('frame');` +
		`function syncFrame(){if(frame&&frame.contentWindow){frame.contentWindow.postMessage({type:'vito:state',payload:state},'*');}}` +
		`async function sendOp(op){if(!hasSession){const jr=await fetch('/api/v1/spaces/'+slug+'/guest-join',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Visitante'})});if(jr.ok)hasSession=true;}const r=await fetch('/api/v1/spaces/'+slug+'/ops',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(op)});if(!r.ok)throw new Error('Erro ao salvar');const out=await r.json();state={version:out.state_version,data:JSON.parse(out.state_json||'{}')};syncFrame();return out;}` +
		`window.addEventListener('message',async e=>{const m=e.data||{};if(m.type==='vito:resize'&&frame&&typeof m.height==='number'){frame.style.height=Math.max(120,m.height)+'px';return;}if(m.type!=='vito:req')return;try{let out=null;if(m.method==='getContext'){out={slug,title:` + jsonForScript(sp.Title) + `};}else if(m.method==='getState'){out=state;}else if(m.method==='dispatch'){out=await sendOp(m.payload);}else if(m.method==='askVito'){const r=await fetch('/api/v1/spaces/'+slug+'/ask',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(m.payload)});if(!r.ok)throw new Error('Falha ao consultar Vito');out=await r.json();}frame&&frame.contentWindow.postMessage({type:'vito:res',id:m.id,data:out},'*');}catch(err){frame&&frame.contentWindow.postMessage({type:'vito:res',id:m.id,error:err.message},'*');}});` +
		`frame.addEventListener('load',syncFrame);const es=new EventSource('/api/v1/spaces/'+slug+'/events');es.addEventListener('snapshot',ev=>{const d=JSON.parse(ev.data);state={version:d.state_version,data:JSON.parse(d.state_json||'{}')};syncFrame();});es.addEventListener('state.updated',ev=>{const d=JSON.parse(ev.data);state={version:d.state_version,data:JSON.parse(d.state_json||'{}')};syncFrame();});` +
		`</script></body></html>`
}

// RenderHostHTML renderiza a página pública /s/<slug> com o Design System Vito (Light + Dark),
// Open Graph, zero fricção para convidados e suporte nativo a poll, trip, goal e custom_artifact.
func RenderHostHTML(sp *Space, hasGuestSession bool, turnstileSiteKey ...string) string {
	if sp.Kind == KindCustomArtifact {
		return renderArtifactHostHTML(sp, hasGuestSession)
	}
	escTitle := html.EscapeString(sp.Title)
	escSlug := html.EscapeString(sp.Slug)
	desc := "Colaboração organizada com Vito."
	if sp.Kind == KindPoll {
		desc = "Vote em tempo real — sem precisar baixar aplicativo."
	} else if sp.Kind == KindTrip {
		desc = "Roteiro e lista compartilhada em tempo real."
	} else if sp.Kind == KindGoal {
		desc = "Meta e checklist em grupo em tempo real."
	}
	escDesc := html.EscapeString(desc)

	siteKey := ""
	if len(turnstileSiteKey) > 0 {
		siteKey = strings.TrimSpace(turnstileSiteKey[0])
	}
	turnstileScript := ""
	turnstileDiv := ""
	if siteKey != "" {
		escKey := html.EscapeString(siteKey)
		turnstileScript = `<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>`
		turnstileDiv = `<div class="cf-turnstile" data-sitekey="` + escKey + `"></div>`
	}

	iframeHTML := defaultInteractiveTemplate(sp)
	if strings.TrimSpace(sp.ArtifactCode) != "" {
		iframeHTML = sp.ArtifactCode
	}
	sdkScript := vitoMicroSDKScript
	srcdoc := html.EscapeString(sdkScript + iframeHTML)
	mainContent := `<div class="vito-frame"><iframe id="frame" allowtransparency="true" sandbox="allow-scripts allow-forms" srcdoc="` + srcdoc + `" style="width:100%;height:190px;border:0;display:block;background:transparent;color-scheme:light dark"></iframe></div>`

	extraCSS := `
.vito-hero-row{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:6px}
.vito-brand-pill{display:inline-flex;align-items:center;gap:6px;padding:4px 10px 4px 6px;border-radius:999px;background:var(--surf);font-size:12px;font-weight:600;color:var(--muted)}
.vito-actions-row{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.id-form .row.end{justify-content:flex-end}
`

	avatarsHTML, namesLabel, presenceLabel := buildParticipants(sp)
	presentiJSON := jsonForScript(presenceLabel)

	guestOpenClass := ""
	if !hasGuestSession {
		guestOpenClass = ""
	}
	guestInit := "false"
	if hasGuestSession {
		guestInit = "true"
	}
	guestAvatar := avatarSpan("Você")

	return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
		`<meta name="color-scheme" content="light dark">` +
		`<title>` + escTitle + ` · Vito</title>` +
		`<meta property="og:title" content="` + escTitle + ` · Vito">` +
		`<meta property="og:description" content="` + escDesc + `">` +
		`<meta property="og:type" content="website">` +
		turnstileScript +
		`<style>` + WebDesignSystemCSS + extraCSS + `</style></head><body>` +
		`<div class="vito-shell">` +
		`<section class="hero"><div class="vito-hero-row"><span class="vito-brand-pill">` + vitoSpacesMascotSVG + `<span>Vito</span></span><span class="vito-chip" id="status"><span class="vito-dot"></span>` + presenceLabel + `</span></div><h1>` + escTitle + `</h1><p id="subMeta">` + escDesc + `</p></section>` +
		`<div class="c-people"><span class="av-stack">` + avatarsHTML + `</span><div class="who"><b>` + namesLabel + `</b></div></div>` +
		mainContent +
		`<div class="vito-card identity guest-prompt` + guestOpenClass + `" id="guestBar">` +
		`<div class="id-top" id="toggleGuest">` + guestAvatar + `<div class="grow"><b>Participar com seu nome</b><span class="sub">Aparece nos votos e itens marcados</span></div><span class="vito-chip" style="background:var(--surf-2);color:var(--ink)">Definir</span></div>` +
		`<div class="id-form"><div class="row"><input class="id-input" id="guestName" placeholder="Seu nome (ex.: Marina)" maxlength="60" autocomplete="off" aria-label="Seu nome"><button class="vito-btn" id="joinBtn" type="button">Salvar</button></div>` +
		`<input class="id-input" id="guestEmail" type="email" placeholder="Seu e-mail para receber confirmação (opcional)" maxlength="120" aria-label="Seu e-mail">` +
		turnstileDiv +
		`<div class="row end"><button class="vito-btn vito-btn-sec" id="cancelJoin" type="button">Agora não</button></div></div></div>` +
		`<div class="ask-wrap"><div class="vito-actions-row"><button class="vito-btn vito-btn-sec" id="askBtn" type="button">Perguntar ao Vito</button><a class="vito-btn vito-btn-sec" href="/s/` + escSlug + `/ics">Exportar agenda</a></div><div class="vito-reply" id="vitoReply" role="status" aria-live="polite"></div></div>` +
		`<footer class="vito-foot"><div class="vito-theme-seg" id="vitoThemeSeg" role="group" aria-label="Tema"><button type="button" data-theme-set="light">Claro</button><button type="button" data-theme-set="dark">Escuro</button><button type="button" data-theme-set="graphite">Cinza</button></div><span>Organizado com Vito</span></footer>` +
		`</div><script>` +
		`const slug=` + jsonForScript(sp.Slug) + `;const kind=` + jsonForScript(sp.Kind) + `;let hasSession=` + guestInit + `;let pendingOp=null;` +
		`const presenceLabel=` + presentiJSON + `;` +
		`let state={version:` + fmt.Sprintf("%d", sp.StateVersion) + `,data:` + safeInlineJSON(sp.StateJSON) + `};` +
		`const frame=document.getElementById('frame');const appEl=document.getElementById('app');const guestBar=document.getElementById('guestBar');const statusEl=document.getElementById('status');` +
		`(function(){const p=new URLSearchParams(location.search).get('theme');let t=p||(localStorage.getItem('vito_web_theme')||'');if(t!=='light'&&t!=='dark'&&t!=='graphite'){t='';}window.__vitoTheme=t;window.applyWebTheme=function(next){window.__vitoTheme=next;if(next){document.documentElement.dataset.theme=next;try{localStorage.setItem('vito_web_theme',next);}catch{}}else{delete document.documentElement.dataset.theme;try{localStorage.removeItem('vito_web_theme');}catch{}}document.querySelectorAll('[data-theme-set]').forEach(b=>b.classList.toggle('on',b.getAttribute('data-theme-set')===next));if(frame&&frame.contentWindow){frame.contentWindow.postMessage({type:'vito:theme',theme:next},'*');}};if(t)window.applyWebTheme(t);document.querySelectorAll('[data-theme-set]').forEach(b=>{b.onclick=()=>window.applyWebTheme(b.getAttribute('data-theme-set'));});if(frame)frame.addEventListener('load',()=>{if(window.__vitoTheme)frame.contentWindow.postMessage({type:'vito:theme',theme:window.__vitoTheme},'*');});})();` +
		`async function sendOp(op){if(!hasSession){pendingOp=op;guestBar.classList.add('open');document.getElementById('guestName').focus();return null;}const r=await fetch('/api/v1/spaces/'+slug+'/ops',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(op)});if(r.status===401||r.status===403){hasSession=false;pendingOp=op;guestBar.classList.add('open');return null;}if(!r.ok)throw new Error('Erro ao salvar');const out=await r.json();state={version:out.state_version,data:JSON.parse(out.state_json||'{}')};renderAll();return out;}` +
		`function renderAll(){if(frame&&frame.contentWindow){frame.contentWindow.postMessage({type:'vito:state',payload:state},'*');return;}if(!appEl)return;const d=state.data||{};appEl.innerHTML='';if(kind==='poll'){const opts=d.options||[];const votes=d.votes||{};let total=0,max=0;opts.forEach(o=>{const id=typeof o==='string'?o:(o.id||o.label);const c=(votes[id]||[]).length;total+=c;if(c>max)max=c;});document.getElementById('subMeta').textContent=total+(total===1?' voto registrado':' votos registrados');opts.forEach(o=>{const id=typeof o==='string'?o:(o.id||o.label);const lbl=typeof o==='string'?o:(o.label||o.id);const c=(votes[id]||[]).length;const pct=total>0?Math.round((c/total)*100):0;const b=document.createElement('button');b.className='opt'+(max>0&&c===max?' lead':'');b.innerHTML='<div class="opt-top"><span>'+String(lbl).replace(/[&<>]/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[ch]))+'</span><span class="opt-count">'+c+(c===1?' voto':' votos')+'</span></div><div class="bar"><div class="fill" style="width:'+pct+'%"></div></div>';b.onclick=()=>sendOp({type:'toggle_vote',path:'votes',item_id:id});appEl.appendChild(b);});}else{const items=d.items||[];document.getElementById('subMeta').textContent=items.length+(items.length===1?' item':' itens');if(items.length===0){appEl.innerHTML='<p style="color:var(--muted);margin:0;text-align:center">Nenhum item adicionado ainda.</p>';}items.forEach(it=>{const row=document.createElement('div');row.className='check-item'+(it.done?' done':'');row.textContent=(it.done?'✓ ':'○ ')+(it.title||'Item');row.onclick=()=>sendOp({type:'upsert_item',path:'items',item_id:it.id,value:{...it,done:!it.done}});appEl.appendChild(row);});}}` +
		`async function joinGuest(){const name=document.getElementById('guestName').value.trim();if(!name)return;const email=document.getElementById('guestEmail').value.trim();const tsEl=document.querySelector('[name="cf-turnstile-response"]');const turnstile_token=tsEl?tsEl.value:'';const r=await fetch('/api/v1/spaces/'+slug+'/guest-join',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,email,turnstile_token})});if(r.ok){hasSession=true;guestBar.classList.remove('open');if(pendingOp){const op=pendingOp;pendingOp=null;await sendOp(op);}renderAll();}}` +
		`document.getElementById('joinBtn').onclick=joinGuest;` +
		`document.getElementById('guestName').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();joinGuest();}});` +
		`document.getElementById('cancelJoin').onclick=()=>{pendingOp=null;guestBar.classList.remove('open');};` +
		`const tg=document.getElementById('toggleGuest');if(tg)tg.onclick=()=>{guestBar.classList.toggle('open');if(guestBar.classList.contains('open'))document.getElementById('guestName').focus();};` +
		`document.getElementById('askBtn').onclick=async()=>{const box=document.getElementById('vitoReply');box.style.display='block';box.textContent='Consultando o Vito…';try{const r=await fetch('/api/v1/spaces/'+slug+'/ask',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prompt:'Resuma o status atual desta colaboração.'})});const j=await r.json();box.textContent=j.reply||'Sem resposta no momento.';}catch{box.textContent='Não foi possível consultar o Vito agora.';}};` +
		`window.addEventListener('message',async e=>{const m=e.data||{};if(m.type==='vito:resize'&&frame&&typeof m.height==='number'){frame.style.height=Math.max(120,m.height)+'px';return;}if(m.type!=='vito:req')return;try{let out=null;if(m.method==='getContext'){out={slug,title:` + jsonForScript(sp.Title) + `};}else if(m.method==='getState'){out=state;}else if(m.method==='dispatch'){out=await sendOp(m.payload);}else if(m.method==='askVito'){const r=await fetch('/api/v1/spaces/'+slug+'/ask',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(m.payload)});if(!r.ok)throw new Error('Falha ao consultar Vito');out=await r.json();}frame&&frame.contentWindow.postMessage({type:'vito:res',id:m.id,data:out},'*');}catch(err){frame&&frame.contentWindow.postMessage({type:'vito:res',id:m.id,error:err.message},'*');}});` +
		`renderAll();const es=new EventSource('/api/v1/spaces/'+slug+'/events');es.onopen=()=>{statusEl.innerHTML='<span class="vito-dot"></span>'+presenceLabel;};es.addEventListener('snapshot',ev=>{const d=JSON.parse(ev.data);state={version:d.state_version,data:JSON.parse(d.state_json||'{}')};renderAll();});es.addEventListener('state.updated',ev=>{const d=JSON.parse(ev.data);state={version:d.state_version,data:JSON.parse(d.state_json||'{}')};renderAll();});` +
		`</script></body></html>`
}

// defaultInteractiveTemplate renderiza a UI interativa padrão (poll, trip, goal, booking)
// dentro do iframe sandbox com o Design System Vito v6 (Light + Dark + Cinza GPT sem fundo branco forçado).
func defaultInteractiveTemplate(sp *Space) string {
	return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="color-scheme" content="light dark"><style>:root{color-scheme:light dark;--surf:#f4f4f5;--surf-2:#e6e6e9;--ink:#0a0a0a;--muted:#55555c;--line:rgba(17,17,19,.08);--acc:#0aa55c;--pink:#c2185b;--pink-bg:#fce0ec}@media(prefers-color-scheme:dark){:root{--surf:#171717;--surf-2:#232326;--ink:#f5f5f7;--muted:#9a9aa2;--line:rgba(255,255,255,.08);--acc:#2dd17f;--pink:#ff55b0;--pink-bg:#3a1229}}html[data-theme="light"]{color-scheme:light;--surf:#f4f4f5;--surf-2:#e6e6e9;--ink:#0a0a0a;--muted:#55555c;--line:rgba(17,17,19,.08);--acc:#0aa55c;--pink:#c2185b;--pink-bg:#fce0ec}html[data-theme="dark"]{color-scheme:dark;--surf:#171717;--surf-2:#232326;--ink:#f5f5f7;--muted:#9a9aa2;--line:rgba(255,255,255,.08);--acc:#2dd17f;--pink:#ff55b0;--pink-bg:#3a1229}html[data-theme="graphite"]{color-scheme:dark;--surf:#2f2f2f;--surf-2:#3a3a3d;--ink:#ececec;--muted:#b4b4b4;--line:rgba(255,255,255,.09);--acc:#2dd17f;--pink:#ff55b0;--pink-bg:#3a1229}*{box-sizing:border-box}html,body{margin:0;padding:0;background:var(--surf);color:var(--ink);font-family:"Inter","Geist",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased}#list{padding:14px 16px 16px}.meta-row{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px}.meta-line{font-size:12.5px;font-weight:600;color:var(--muted);margin:0;font-variant-numeric:tabular-nums}.opt{position:relative;overflow:hidden;width:100%;text-align:left;background:var(--surf-2);border:0;border-radius:14px;padding:13px 14px;margin-bottom:8px;cursor:pointer;color:var(--ink);font-family:inherit;transition:opacity .15s}.opt:last-child{margin-bottom:0}.opt.lead{box-shadow:inset 0 0 0 1.5px var(--ink)}.opt-fill{position:absolute;inset:0;width:0;background:var(--pink-bg);opacity:.45;transition:width .35s ease}.opt-top{position:relative;display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:14.5px;font-weight:600}.opt-lead{font-size:11px;font-weight:600;color:var(--pink);background:var(--pink-bg);padding:2px 8px;border-radius:999px;margin-left:auto}.opt-count{font-size:12.5px;color:var(--muted);font-weight:600;font-variant-numeric:tabular-nums;font-family:"Geist Mono",ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace}.bar{position:relative;height:4px;border-radius:999px;background:rgba(127,127,127,.2);overflow:hidden;margin-top:8px}.fill{height:4px;border-radius:999px;background:var(--ink);transition:width .25s ease}.opt.lead .fill{background:var(--acc)}.plan-progress{height:5px;border-radius:999px;background:var(--surf-2);overflow:hidden;margin:0 0 10px}.plan-progress i{display:block;height:100%;border-radius:999px;background:var(--acc);transition:width .3s ease}.check-list{display:flex;flex-direction:column}.check-item{display:flex;align-items:center;gap:12px;padding:12px 2px;border-top:1px solid var(--line);cursor:pointer;font-size:15px;font-weight:500}.check-item:first-child{border-top:0;padding-top:6px}.check-box{flex:none;width:20px;height:20px;border-radius:6px;border:1.8px solid var(--muted);display:grid;place-items:center;font-size:12px;font-weight:700;color:#fff}.check-item.done .check-box{background:var(--acc);border-color:var(--acc)}.check-item.done span.lbl{opacity:.52;text-decoration:line-through}</style></head><body><div id="list"></div><script>const kind=` + jsonForScript(sp.Kind) + `;window.addEventListener('message',e=>{const m=e.data||{};if(m.type==='vito:theme'){if(m.theme)document.documentElement.dataset.theme=m.theme;else delete document.documentElement.dataset.theme;}});function esc(v){return String(v||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}function reportH(){try{parent.postMessage({type:'vito:resize',height:document.getElementById('list').offsetHeight+4},'*');}catch{}}function render(s){const el=document.getElementById('list');const data=(s&&s.data)||{};el.innerHTML='';if(kind==='poll'||kind==='booking'){const opts=data.options||[];const votes=data.votes||{};let total=0,max=0;opts.forEach(o=>{const id=typeof o==='string'?o:(o.id||o.label);const c=(votes[id]||[]).length;total+=c;if(c>max)max=c;});el.innerHTML='<div class="meta-row"><p class="meta-line">'+total+(total===1?' voto':' votos')+'</p><p class="meta-line">Toque para votar</p></div>';opts.forEach(o=>{const id=typeof o==='string'?o:(o.id||o.label);const lbl=typeof o==='string'?o:(o.label||o.id);const c=(votes[id]||[]).length;const pct=total>0?Math.round((c/total)*100):0;const isLead=max>0&&c===max;const b=document.createElement('button');b.className='opt'+(isLead?' lead':'');b.innerHTML='<span class="opt-fill" style="width:'+pct+'%"></span><div class="opt-top"><span>'+esc(lbl)+'</span>'+(isLead?'<span class="opt-lead">Liderando</span>':'')+'<span class="opt-count">'+pct+'% · '+c+'</span></div><div class="bar"><div class="fill" style="width:'+pct+'%"></div></div>';b.onclick=()=>window.VitoSpace.dispatch({type:'toggle_vote',path:'votes',item_id:id});el.appendChild(b);});}else{const items=data.items||[];if(items.length===0){el.innerHTML='<p class="meta-line" style="text-align:center;margin:14px 0">Nenhum item adicionado ainda.</p>';reportH();return;}const done=items.filter(it=>it.done).length;const pct=Math.round((done/items.length)*100);el.innerHTML='<div class="meta-row"><p class="meta-line">'+done+' de '+items.length+' feitos</p><p class="meta-line">'+pct+'%</p></div><div class="plan-progress"><i style="width:'+pct+'%"></i></div>';const wrap=document.createElement('div');wrap.className='check-list';items.forEach(it=>{const row=document.createElement('div');row.className='check-item'+(it.done?' done':'');row.innerHTML='<span class="check-box">'+(it.done?'✓':'')+'</span><span class="lbl">'+esc(it.title||'Item')+'</span>';row.onclick=()=>window.VitoSpace.dispatch({type:'upsert_item',path:'items',item_id:it.id,value:{...it,done:!it.done}});wrap.appendChild(row);});el.appendChild(wrap);}reportH();}window.VitoSpace.getState().then(render);window.VitoSpace.subscribe(render);</script></body></html>`
}

// RenderICS gera exportação .ics usando data/horário acordado em state_json (se existir)
// ou fallback determinístico (próximo dia útil às 19h UTC) em vez de time.Now().
func RenderICS(sp *Space) string {
	start := time.Now().UTC().Truncate(time.Hour).Add(24 * time.Hour)
	var stateMap map[string]any
	if err := json.Unmarshal([]byte(sp.StateJSON), &stateMap); err == nil {
		for _, key := range []string{"scheduled_at", "start_at", "date"} {
			if raw, ok := stateMap[key].(string); ok && raw != "" {
				if parsed, err := time.Parse(time.RFC3339, raw); err == nil {
					start = parsed.UTC()
					break
				}
			}
		}
	}
	now := time.Now().UTC().Format("20060102T150405Z")
	dtStart := start.Format("20060102T150405Z")
	dtEnd := start.Add(1 * time.Hour).Format("20060102T150405Z")
	return strings.Join([]string{
		"BEGIN:VCALENDAR",
		"VERSION:2.0",
		"PRODID:-//Vito//Colaboracoes//PT-BR",
		"BEGIN:VEVENT",
		"UID:" + sp.ID + "@vito.rasppi.cloud",
		"DTSTAMP:" + now,
		"DTSTART:" + dtStart,
		"DTEND:" + dtEnd,
		"SUMMARY:" + strings.ReplaceAll(sp.Title, "\n", " "),
		"DESCRIPTION:Organizado com Vito - " + PublicWebBaseURL() + "/s/" + sp.Slug,
		"END:VEVENT",
		"END:VCALENDAR",
		"",
	}, "\r\n")
}
