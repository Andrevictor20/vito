package spaces

import (
	"encoding/json"
	"fmt"
	"html"
	"strings"
	"time"
)

const vitoSpacesMascotSVG = `<svg width="24" height="24" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M11 20C11 12.8203 16.8203 7 24 7C31.1797 7 37 12.8203 37 20V21H11V20Z" fill="#FF2A85"/><rect x="8" y="18" width="32" height="5" rx="2.5" fill="#FF2A85"/><rect x="9" y="20" width="30" height="22" rx="11" fill="#0D1322"/><rect x="13" y="25" width="22" height="10" rx="5" fill="#16213A"/><rect x="16.5" y="27.5" width="5" height="5" rx="2.5" fill="#00F5D4"/><rect x="26.5" y="27.5" width="5" height="5" rx="2.5" fill="#00F5D4"/></svg>`

// RenderHostHTML renderiza a página pública /s/<slug> com o Design System Vito (Light + Dark),
// Open Graph, zero fricção para convidados e suporte nativo a poll, trip, goal e custom_artifact.
func RenderHostHTML(sp *Space, hasGuestSession bool, turnstileSiteKey ...string) string {
	escTitle := html.EscapeString(sp.Title)
	escSlug := html.EscapeString(sp.Slug)
	ogDesc := "Participe ao vivo desta colaboração organizada com Vito."
	if sp.Kind == KindPoll {
		ogDesc = "Vote na opção ideal em tempo real — sem precisar baixar aplicativo."
	} else if sp.Kind == KindTrip {
		ogDesc = "Acompanhe e edite o roteiro colaborativo em tempo real."
	}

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
	sdkScript := `<script>(function(){const pending=new Map();let seq=0;const listeners=[];window.addEventListener('message',e=>{const m=e.data||{};if(m.type==='vito:res'&&pending.has(m.id)){const fn=pending.get(m.id);pending.delete(m.id);m.error?fn.rej(new Error(m.error)):fn.res(m.data);}else if(m.type==='vito:state'){listeners.forEach(cb=>cb(m.payload));}});function call(method,payload){return new Promise((res,rej)=>{const id=++seq;pending.set(id,{res,rej});parent.postMessage({type:'vito:req',id,method,payload},'*');});}window.VitoSpace={getContext:()=>call('getContext'),getState:()=>call('getState'),subscribe:cb=>{listeners.push(cb);return()=>{const i=listeners.indexOf(cb);if(i>=0)listeners.splice(i,1);};},dispatch:op=>call('dispatch',op),askVito:prompt=>call('askVito',{prompt})};})();</script>`
	srcdoc := html.EscapeString(sdkScript + iframeHTML)
	iframeMinH := "300px"
	if strings.TrimSpace(sp.ArtifactCode) != "" {
		iframeMinH = "68vh"
	}
	mainContent := `<iframe id="frame" sandbox="allow-scripts allow-forms" srcdoc="` + srcdoc + `" style="width:100%;min-height:` + iframeMinH + `;border:1px solid var(--line);border-radius:22px;background:var(--card)"></iframe>`

	extraCSS := `
.hero{text-align:center;padding:8px 0 4px}
.hero h1{margin:0;font-size:26px;font-weight:700;letter-spacing:-0.04em}
.hero p{margin:6px 0 0;font-size:14px;color:var(--muted)}
.opt{width:100%;text-align:left;background:var(--card);border:1px solid var(--line);border-radius:16px;padding:14px 16px;margin-bottom:10px;cursor:pointer;color:var(--ink);font-family:inherit;transition:border-color .15s}
.opt.lead{border-color:var(--ink)}
.opt-top{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:15px;font-weight:600}
.opt-count{font-size:13px;color:var(--muted);font-weight:500;font-variant-numeric:tabular-nums;font-family:"Geist Mono",ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace}
.bar{height:7px;border-radius:999px;background:var(--surf);overflow:hidden;margin-top:10px}
.fill{height:7px;border-radius:999px;background:var(--ink);transition:width .25s ease}
.opt.lead .fill{background:var(--acc)}
.check-item{display:flex;align-items:center;gap:10px;padding:12px 14px;border:1px solid var(--line);border-radius:14px;margin-bottom:8px;cursor:pointer;background:var(--card)}
.check-item.done{opacity:.6;text-decoration:line-through}
.guest-prompt{display:none;flex-direction:column;gap:10px;margin-bottom:12px}
.guest-prompt.open{display:flex}
.guest-prompt input{width:100%;padding:11px 14px;border-radius:12px;border:1px solid var(--line);background:var(--surf);color:var(--ink);font-family:inherit;font-size:14px;outline:none}
.ask-wrap{display:flex;flex-direction:column;align-items:center;gap:10px;margin-top:6px}
.vito-reply{width:100%;padding:14px 16px;border-radius:16px;background:var(--card);border:1px solid var(--line);font-size:14px;line-height:1.5;display:none}
`
	guestInit := "false"
	if hasGuestSession {
		guestInit = "true"
	}

	return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
		`<title>` + escTitle + ` · Vito</title>` +
		`<meta property="og:title" content="` + escTitle + ` · Vito">` +
		`<meta property="og:description" content="` + html.EscapeString(ogDesc) + `">` +
		`<meta property="og:type" content="website">` +
		turnstileScript +
		`<style>` + WebDesignSystemCSS + extraCSS + `</style></head><body>` +
		`<div class="vito-shell">` +
		`<header class="vito-top"><span class="vito-brand">` + vitoSpacesMascotSVG + `vito</span><span class="vito-live" id="status"><span class="vito-dot"></span>Ao vivo</span></header>` +
		`<section class="hero"><h1>` + escTitle + `</h1><p id="subMeta">Tempo real · Colaboração Vito</p></section>` +
		`<div class="vito-card guest-prompt" id="guestBar"><strong style="font-size:14px">Como devemos te identificar?</strong>` +
		`<input id="guestName" placeholder="Seu nome" maxlength="60">` +
		`<input id="guestEmail" type="email" placeholder="Seu e-mail para receber confirmação (opcional)" maxlength="120">` +
		turnstileDiv +
		`<div style="display:flex;gap:8px"><button class="vito-btn" id="joinBtn">Continuar</button><button class="vito-btn vito-btn-sec" id="cancelJoin" type="button">Agora não</button></div></div>` +
		mainContent +
		`<div class="ask-wrap"><button class="vito-btn vito-btn-sec" id="askBtn" type="button">Perguntar ao Vito</button><div class="vito-reply" id="vitoReply"></div></div>` +
		`<footer class="vito-foot"><a href="/s/` + escSlug + `/ics">Exportar .ics</a><span>Organizado com Vito</span></footer>` +
		`</div><script>` +
		`const slug=` + fmt.Sprintf("%q", sp.Slug) + `;const kind=` + fmt.Sprintf("%q", sp.Kind) + `;let hasSession=` + guestInit + `;let pendingOp=null;` +
		`let state={version:` + fmt.Sprintf("%d", sp.StateVersion) + `,data:` + sp.StateJSON + `};` +
		`const frame=document.getElementById('frame');const appEl=document.getElementById('app');const guestBar=document.getElementById('guestBar');const statusEl=document.getElementById('status');` +
		`async function sendOp(op){if(!hasSession){pendingOp=op;guestBar.classList.add('open');document.getElementById('guestName').focus();return null;}const r=await fetch('/api/v1/spaces/'+slug+'/ops',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(op)});if(r.status===401||r.status===403){hasSession=false;pendingOp=op;guestBar.classList.add('open');return null;}if(!r.ok)throw new Error('Erro ao salvar');const out=await r.json();state={version:out.state_version,data:JSON.parse(out.state_json||'{}')};renderAll();return out;}` +
		`function renderAll(){if(frame&&frame.contentWindow){frame.contentWindow.postMessage({type:'vito:state',payload:state},'*');return;}if(!appEl)return;const d=state.data||{};appEl.innerHTML='';if(kind==='poll'){const opts=d.options||[];const votes=d.votes||{};let total=0,max=0;opts.forEach(o=>{const id=typeof o==='string'?o:(o.id||o.label);const c=(votes[id]||[]).length;total+=c;if(c>max)max=c;});document.getElementById('subMeta').textContent=total+(total===1?' voto registrado':' votos registrados');opts.forEach(o=>{const id=typeof o==='string'?o:(o.id||o.label);const lbl=typeof o==='string'?o:(o.label||o.id);const c=(votes[id]||[]).length;const pct=total>0?Math.round((c/total)*100):0;const b=document.createElement('button');b.className='opt'+(max>0&&c===max?' lead':'');b.innerHTML='<div class="opt-top"><span>'+lbl.replace(/</g,'&lt;')+'</span><span class="opt-count">'+c+(c===1?' voto':' votos')+'</span></div><div class="bar"><div class="fill" style="width:'+pct+'%"></div></div>';b.onclick=()=>sendOp({type:'toggle_vote',path:'votes',item_id:id});appEl.appendChild(b);});}else{const items=d.items||[];document.getElementById('subMeta').textContent=items.length+(items.length===1?' item':' itens');if(items.length===0){appEl.innerHTML='<p style="color:var(--muted);margin:0;text-align:center">Nenhum item adicionado ainda.</p>';}items.forEach(it=>{const row=document.createElement('div');row.className='check-item'+(it.done?' done':'');row.textContent=(it.done?'✓ ':'○ ')+(it.title||'Item');row.onclick=()=>sendOp({type:'upsert_item',path:'items',item_id:it.id,value:{...it,done:!it.done}});appEl.appendChild(row);});}}` +
		`document.getElementById('joinBtn').onclick=async()=>{const name=document.getElementById('guestName').value.trim();if(!name)return;const email=document.getElementById('guestEmail').value.trim();const tsEl=document.querySelector('[name="cf-turnstile-response"]');const turnstile_token=tsEl?tsEl.value:'';const r=await fetch('/api/v1/spaces/'+slug+'/guest-join',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,email,turnstile_token})});if(r.ok){hasSession=true;guestBar.classList.remove('open');if(pendingOp){const op=pendingOp;pendingOp=null;await sendOp(op);}renderAll();}};` +
		`document.getElementById('cancelJoin').onclick=()=>{pendingOp=null;guestBar.classList.remove('open');};` +
		`document.getElementById('askBtn').onclick=async()=>{const box=document.getElementById('vitoReply');box.style.display='block';box.textContent='Consultando o Vito…';try{const r=await fetch('/api/v1/spaces/'+slug+'/ask',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prompt:'Resuma o status atual desta colaboração.'})});const j=await r.json();box.textContent=j.reply||'Sem resposta no momento.';}catch{box.textContent='Não foi possível consultar o Vito agora.';}};` +
		`window.addEventListener('message',async e=>{const m=e.data||{};if(m.type!=='vito:req')return;try{let out=null;if(m.method==='getContext'){out={slug,title:` + fmt.Sprintf("%q", sp.Title) + `};}else if(m.method==='getState'){out=state;}else if(m.method==='dispatch'){out=await sendOp(m.payload);}else if(m.method==='askVito'){const r=await fetch('/api/v1/spaces/'+slug+'/ask',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(m.payload)});if(!r.ok)throw new Error('Falha ao consultar Vito');out=await r.json();}frame&&frame.contentWindow.postMessage({type:'vito:res',id:m.id,data:out},'*');}catch(err){frame&&frame.contentWindow.postMessage({type:'vito:res',id:m.id,error:err.message},'*');}});` +
		`renderAll();const es=new EventSource('/api/v1/spaces/'+slug+'/events');es.onopen=()=>{statusEl.innerHTML='<span class="vito-dot"></span>Ao vivo';};es.addEventListener('snapshot',ev=>{const d=JSON.parse(ev.data);state={version:d.state_version,data:JSON.parse(d.state_json||'{}')};renderAll();});es.addEventListener('state.updated',ev=>{const d=JSON.parse(ev.data);state={version:d.state_version,data:JSON.parse(d.state_json||'{}')};renderAll();});` +
		`</script></body></html>`
}

// defaultInteractiveTemplate renderiza a UI interativa padrão (poll, trip, goal, booking)
// dentro do iframe sandbox com o mesmo Design System Vito (Light + Dark).
func defaultInteractiveTemplate(sp *Space) string {
	return `<style>:root{--card:#ffffff;--surf:#f4f4f4;--ink:#0a0a0a;--muted:#595959;--line:#e6e6e6;--acc:#0aa55c}@media(prefers-color-scheme:dark){:root{--card:#0a0a0a;--surf:#171717;--ink:#f5f5f5;--muted:#8c8c8c;--line:#262626;--acc:#2dd17f}}*{box-sizing:border-box}body{margin:0;padding:18px;background:var(--card);color:var(--ink);font-family:"Geist",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}.opt{width:100%;text-align:left;background:var(--card);border:1px solid var(--line);border-radius:16px;padding:14px 16px;margin-bottom:10px;cursor:pointer;color:var(--ink);font-family:inherit}.opt.lead{border-color:var(--ink)}.opt-top{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:15px;font-weight:600}.opt-count{font-size:13px;color:var(--muted);font-weight:500;font-variant-numeric:tabular-nums;font-family:"Geist Mono",ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace}.bar{height:7px;border-radius:999px;background:var(--surf);overflow:hidden;margin-top:10px}.fill{height:7px;border-radius:999px;background:var(--ink);transition:width .25s ease}.opt.lead .fill{background:var(--acc)}.check-item{display:flex;align-items:center;gap:10px;padding:12px 14px;border:1px solid var(--line);border-radius:14px;margin-bottom:8px;cursor:pointer}.check-item.done{opacity:.6;text-decoration:line-through}</style><div id="list"></div><script>const kind=` + fmt.Sprintf("%q", sp.Kind) + `;function render(s){const el=document.getElementById('list');const data=(s&&s.data)||{};el.innerHTML='';if(kind==='poll'){const opts=data.options||[];const votes=data.votes||{};let total=0,max=0;opts.forEach(o=>{const id=typeof o==='string'?o:(o.id||o.label);const c=(votes[id]||[]).length;total+=c;if(c>max)max=c;});opts.forEach(o=>{const id=typeof o==='string'?o:(o.id||o.label);const lbl=typeof o==='string'?o:(o.label||o.id);const c=(votes[id]||[]).length;const pct=total>0?Math.round((c/total)*100):0;const b=document.createElement('button');b.className='opt'+(max>0&&c===max?' lead':'');b.innerHTML='<div class="opt-top"><span>'+lbl.replace(/</g,'&lt;')+'</span><span class="opt-count">'+c+(c===1?' voto':' votos')+'</span></div><div class="bar"><div class="fill" style="width:'+pct+'%"></div></div>';b.onclick=()=>window.VitoSpace.dispatch({type:'toggle_vote',path:'votes',item_id:id});el.appendChild(b);});}else{const items=data.items||[];if(items.length===0){el.innerHTML='<p style="color:var(--muted);text-align:center;margin:12px 0">Nenhum item adicionado ainda.</p>';}items.forEach(it=>{const row=document.createElement('div');row.className='check-item'+(it.done?' done':'');row.textContent=(it.done?'✓ ':'○ ')+(it.title||'Item');row.onclick=()=>window.VitoSpace.dispatch({type:'upsert_item',path:'items',item_id:it.id,value:{...it,done:!it.done}});el.appendChild(row);});}}window.VitoSpace.getState().then(render);window.VitoSpace.subscribe(render);</script>`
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
