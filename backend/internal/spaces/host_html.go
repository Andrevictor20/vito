package spaces

import (
	"fmt"
	"html"
	"strings"
	"time"
)

// RenderHostHTML renderiza a página Host vito.rasppi.cloud/s/<slug> com iframe sandbox isolado e micro-SDK window.VitoSpace.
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

	return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>` + escTitle + ` · Vito Colaborações</title>` + turnstileScript + `<style>*{box-sizing:border-box}body{margin:0;background:radial-gradient(circle at 10% 8%,rgba(10,132,255,0.14),transparent 42%),radial-gradient(circle at 90% 90%,rgba(16,185,129,0.12),transparent 42%),#f4f6fa;color:#111827;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Inter",system-ui,sans-serif;display:flex;flex-direction:column;min-height:100vh}header{display:flex;justify-content:space-between;align-items:center;padding:14px 18px;margin:12px 12px 0;border-radius:22px;background:rgba(255,255,255,0.74);backdrop-filter:blur(22px);-webkit-backdrop-filter:blur(22px);border:1px solid rgba(255,255,255,0.92);box-shadow:0 8px 24px rgba(15,23,42,0.06)}h1{font-size:17px;font-weight:700;letter-spacing:-0.01em;margin:0}.ics{padding:7px 13px;border-radius:999px;background:#e8f1ff;color:#0a84ff;font-size:12px;font-weight:600;text-decoration:none}main{flex:1;display:flex;flex-direction:column;padding:12px}iframe{flex:1;width:100%;border:1px solid rgba(255,255,255,0.92);border-radius:24px;min-height:66vh;background:rgba(255,255,255,0.68);box-shadow:0 12px 32px rgba(15,23,42,0.06)}.guest{margin:12px 12px 0;padding:14px;border-radius:22px;background:rgba(255,255,255,0.74);backdrop-filter:blur(22px);-webkit-backdrop-filter:blur(22px);border:1px solid rgba(255,255,255,0.92);box-shadow:0 8px 24px rgba(15,23,42,0.05);display:flex;flex-wrap:wrap;gap:8px;align-items:center}.guest input{flex:1;min-width:160px;padding:11px 14px;border-radius:14px;border:1px solid rgba(17,24,39,0.08);background:rgba(255,255,255,0.85);color:#111827;font-size:14px;outline:none}.guest button{padding:11px 18px;border-radius:999px;border:0;background:#111827;color:#fff;font-size:14px;font-weight:600;cursor:pointer}footer{padding:10px 18px 16px;display:flex;justify-content:space-between;font-size:12px;color:#6b7280}#status{padding:4px 10px;border-radius:999px;background:rgba(255,255,255,0.7);color:#16a34a;font-weight:600}</style></head><body><header><h1>` + escTitle + `</h1><a class="ics" href="/s/` + escSlug + `/ics">Exportar .ics</a></header><div class="guest" id="guestBar"` + guestHidden + `><input id="guestName" placeholder="Seu nome para participar" maxlength="60">` + turnstileDiv + `<button id="joinBtn">Entrar</button></div><main><iframe id="frame" sandbox="allow-scripts allow-forms" srcdoc="` + srcdoc + `"></iframe></main><footer><span>Organizado com Vito</span><span id="status">Conectando…</span></footer><script>const slug=` + fmt.Sprintf("%q", sp.Slug) + `;let state={version:` + fmt.Sprintf("%d", sp.StateVersion) + `,data:` + sp.StateJSON + `};const frame=document.getElementById('frame');const statusEl=document.getElementById('status');function pushState(){frame.contentWindow&&frame.contentWindow.postMessage({type:'vito:state',payload:state},'*');}window.addEventListener('message',async e=>{const m=e.data||{};if(m.type!=='vito:req')return;try{let out=null;if(m.method==='getContext'){out={slug,title:` + fmt.Sprintf("%q", sp.Title) + `};}else if(m.method==='getState'){out=state;}else if(m.method==='dispatch'){const r=await fetch('/api/v1/spaces/'+slug+'/ops',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(m.payload)});if(!r.ok)throw new Error('Sem permissão');out=await r.json();state={version:out.state_version,data:JSON.parse(out.state_json||'{}')};pushState();}else if(m.method==='askVito'){const r=await fetch('/api/v1/spaces/'+slug+'/ask',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(m.payload)});if(!r.ok)throw new Error('Falha ao consultar Vito');out=await r.json();}frame.contentWindow.postMessage({type:'vito:res',id:m.id,data:out},'*');}catch(err){frame.contentWindow.postMessage({type:'vito:res',id:m.id,error:err.message},'*');}});document.getElementById('joinBtn').onclick=async()=>{const name=document.getElementById('guestName').value.trim();if(!name)return;const tsEl=document.querySelector('[name="cf-turnstile-response"]');const turnstile_token=tsEl?tsEl.value:'';const r=await fetch('/api/v1/spaces/'+slug+'/guest-join',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,turnstile_token})});if(r.ok){document.getElementById('guestBar').style.display='none';pushState();}};const es=new EventSource('/api/v1/spaces/'+slug+'/events');es.onopen=()=>{statusEl.textContent='Tempo real ativo';};es.addEventListener('snapshot',ev=>{const d=JSON.parse(ev.data);state={version:d.state_version,data:JSON.parse(d.state_json||'{}')};pushState();});es.addEventListener('state.updated',ev=>{const d=JSON.parse(ev.data);state={version:d.state_version,data:JSON.parse(d.state_json||'{}')};pushState();});</script></body></html>`
}

func defaultInteractiveTemplate(sp *Space) string {
	return `<div style="padding:20px;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','Inter',system-ui,sans-serif;color:#111827"><h2 style="margin:0 0 14px;font-size:19px;font-weight:700;letter-spacing:-0.01em">` + html.EscapeString(sp.Title) + `</h2><div id="list" style="display:flex;flex-direction:column;gap:10px"></div></div><script>function render(s){const el=document.getElementById('list');const data=(s&&s.data)||{};const opts=data.options||[];const votes=data.votes||{};el.innerHTML='';opts.forEach(o=>{const id=typeof o==='string'?o:(o.id||o.label);const label=typeof o==='string'?o:(o.label||o.id);const count=(votes[id]||[]).length;const btn=document.createElement('button');btn.style.cssText='padding:14px 16px;border-radius:16px;border:1px solid rgba(17,24,39,0.08);background:'+(count>0?'#e8f1ff':'rgba(255,255,255,0.86)')+';color:'+(count>0?'#0a84ff':'#111827')+';display:flex;justify-content:space-between;align-items:center;cursor:pointer;font-size:15px;font-weight:600;box-shadow:0 4px 12px rgba(15,23,42,0.04)';const spL=document.createElement('span');spL.textContent=label;const spC=document.createElement('span');spC.style.cssText='padding:4px 10px;border-radius:999px;font-size:12px;background:'+(count>0?'rgba(10,132,255,0.14)':'rgba(17,24,39,0.06)');spC.textContent=count+' voto(s)';btn.appendChild(spL);btn.appendChild(spC);btn.onclick=()=>window.VitoSpace.dispatch({type:'toggle_vote',path:'votes',item_id:id});el.appendChild(btn);});}window.VitoSpace.getState().then(render);window.VitoSpace.subscribe(render);</script>`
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
		"UID:" + sp.ID + "@vito.rasppi.cloud",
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
