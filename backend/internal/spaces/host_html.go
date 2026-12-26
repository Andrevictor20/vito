package spaces

import (
	"fmt"
	"html"
	"strings"
	"time"
)

// RenderHostHTML renderiza a página Host vito.app/s/<slug> com iframe sandbox isolado e micro-SDK window.VitoSpace.
func RenderHostHTML(sp *Space, hasGuestSession bool, turnstileSiteKey ...string) string {
	escTitle := html.EscapeString(sp.Title)
	escSlug := html.EscapeString(sp.Slug)
	guestHidden := ""
	if hasGuestSession {
		guestHidden = ` style="display:none"`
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

	return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>` + escTitle + ` · Vito Colaborações</title>` + turnstileScript + `<style>body{margin:0;background:#0e0f12;color:#f5f6f8;font-family:-apple-system,system-ui,sans-serif;display:flex;flex-direction:column;min-height:100vh}header{display:flex;justify-content:space-between;align-items:center;padding:12px 16px;border-bottom:1px solid #262a34;background:#14161c}h1{font-size:16px;margin:0}main{flex:1;display:flex;flex-direction:column}iframe{flex:1;width:100%;border:0;min-height:70vh;background:#111318}.guest{padding:16px;background:#17191f;border-bottom:1px solid #262a34;display:flex;gap:8px}.guest input{flex:1;padding:10px 12px;border-radius:10px;border:1px solid #2d313d;background:#0e0f12;color:#fff}.guest button{padding:10px 16px;border-radius:10px;border:0;background:#6366f1;color:#fff;font-weight:600}footer{padding:10px 16px;border-top:1px solid #262a34;display:flex;justify-content:space-between;font-size:12px;color:#9ca3af}footer a{color:#a5b4fc;text-decoration:none}</style></head><body><header><h1>` + escTitle + `</h1><a href="/s/` + escSlug + `/ics" style="color:#a5b4fc;font-size:12px;text-decoration:none">Exportar .ics</a></header><div class="guest" id="guestBar"` + guestHidden + `><input id="guestName" placeholder="Seu nome para participar" maxlength="60">` + turnstileDiv + `<button id="joinBtn">Entrar</button></div><main><iframe id="frame" sandbox="allow-scripts allow-forms" srcdoc="` + srcdoc + `"></iframe></main><footer><span>Organizado com Vito</span><span id="status">Conectando…</span></footer><script>const slug=` + fmt.Sprintf("%q", sp.Slug) + `;let state={version:` + fmt.Sprintf("%d", sp.StateVersion) + `,data:` + sp.StateJSON + `};const frame=document.getElementById('frame');const statusEl=document.getElementById('status');function pushState(){frame.contentWindow&&frame.contentWindow.postMessage({type:'vito:state',payload:state},'*');}window.addEventListener('message',async e=>{const m=e.data||{};if(m.type!=='vito:req')return;try{let out=null;if(m.method==='getContext'){out={slug,title:` + fmt.Sprintf("%q", sp.Title) + `};}else if(m.method==='getState'){out=state;}else if(m.method==='dispatch'){const r=await fetch('/api/v1/spaces/'+slug+'/ops',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(m.payload)});if(!r.ok)throw new Error('Sem permissão');out=await r.json();state={version:out.state_version,data:JSON.parse(out.state_json||'{}')};pushState();}else if(m.method==='askVito'){const r=await fetch('/api/v1/spaces/'+slug+'/ask',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(m.payload)});if(!r.ok)throw new Error('Falha ao consultar Vito');out=await r.json();}frame.contentWindow.postMessage({type:'vito:res',id:m.id,data:out},'*');}catch(err){frame.contentWindow.postMessage({type:'vito:res',id:m.id,error:err.message},'*');}});document.getElementById('joinBtn').onclick=async()=>{const name=document.getElementById('guestName').value.trim();if(!name)return;const tsEl=document.querySelector('[name="cf-turnstile-response"]');const turnstile_token=tsEl?tsEl.value:'';const r=await fetch('/api/v1/spaces/'+slug+'/guest-join',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,turnstile_token})});if(r.ok){document.getElementById('guestBar').style.display='none';pushState();}};const es=new EventSource('/api/v1/spaces/'+slug+'/events');es.onopen=()=>{statusEl.textContent='Tempo real ativo';};es.addEventListener('snapshot',ev=>{const d=JSON.parse(ev.data);state={version:d.state_version,data:JSON.parse(d.state_json||'{}')};pushState();});es.addEventListener('state.updated',ev=>{const d=JSON.parse(ev.data);state={version:d.state_version,data:JSON.parse(d.state_json||'{}')};pushState();});</script></body></html>`
}

func defaultInteractiveTemplate(sp *Space) string {
	return `<div style="padding:18px;font-family:-apple-system,system-ui,sans-serif;color:#f5f6f8"><h2 style="margin:0 0 12px;font-size:18px">` + html.EscapeString(sp.Title) + `</h2><div id="list" style="display:flex;flex-direction:column;gap:8px"></div></div><script>function render(s){const el=document.getElementById('list');const data=(s&&s.data)||{};const opts=data.options||[];const votes=data.votes||{};el.innerHTML='';opts.forEach(o=>{const id=typeof o==='string'?o:(o.id||o.label);const label=typeof o==='string'?o:(o.label||o.id);const count=(votes[id]||[]).length;const btn=document.createElement('button');btn.style.cssText='padding:12px;border-radius:12px;border:1px solid #2e3340;background:#1a1d26;color:#fff;display:flex;justify-content:space-between;cursor:pointer;font-size:14px';btn.textContent=label+' ('+count+')';btn.onclick=()=>window.VitoSpace.dispatch({type:'toggle_vote',path:'votes',item_id:id});el.appendChild(btn);});}window.VitoSpace.getState().then(render);window.VitoSpace.subscribe(render);</script>`
}

// RenderICS gera exportação simples .ics para o rodapé de convidados.
func RenderICS(sp *Space) string {
	now := time.Now().UTC().Format("20060102T150405Z")
	end := time.Now().UTC().Add(1 * time.Hour).Format("20060102T150405Z")
	return strings.Join([]string{
		"BEGIN:VCALENDAR",
		"VERSION:2.0",
		"PRODID:-//Vito//Colaboracoes//PT-BR",
		"BEGIN:VEVENT",
		"UID:" + sp.ID + "@vito.app",
		"DTSTAMP:" + now,
		"DTSTART:" + now,
		"DTEND:" + end,
		"SUMMARY:" + strings.ReplaceAll(sp.Title, "\n", " "),
		"DESCRIPTION:Organizado com Vito - /s/" + sp.Slug,
		"END:VEVENT",
		"END:VCALENDAR",
		"",
	}, "\r\n")
}
