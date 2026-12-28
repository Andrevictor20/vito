package spaces

import "os"

// PublicWebBaseURL retorna a URL pública canônica do Vito para links compartilháveis.
func PublicWebBaseURL() string {
	if v := os.Getenv("PUBLIC_WEB_BASE_URL"); v != "" {
		return v
	}
	return "https://vito.rasppi.cloud"
}

// WebDesignSystemCSS contém os tokens CSS compartilhados entre /s/{slug} e /@{handle},
// espelhando o Design System Vito (Light + Dark automático via prefers-color-scheme,
// tipografia Geist + Geist Mono, superfícies suaves em vidro plano e formas pill).
const WebDesignSystemCSS = `
:root {
  color-scheme: light dark;
  --page: #efefef;
  --card: #ffffff;
  --surf: #f4f4f5;
  --surf-2: #e6e6e9;
  --ink: #0a0a0a;
  --muted: #52525b;
  --faint: #71717a;
  --line: #e4e4e7;
  --acc: #0aa55c;
  --acc-bg: #e3f6ec;
  --blue: #0a7cff;
  --blue-bg: #e6f1ff;
  --pink: #c2185b;
  --pink-bg: #fce0ec;
  --violet: #6543c4;
  --amber: #9a5b00;
  --shape-lg: 24px;
  --shape-full: 999px;
  --elev-card: 0 1px 2px rgba(17, 17, 19, .05), 0 10px 24px -16px rgba(17, 17, 19, .16);
  --elev-sheet: 0 2px 6px rgba(17, 17, 19, .08), 0 14px 30px -14px rgba(17, 17, 19, .22);
}
@media (prefers-color-scheme: dark) {
  :root {
    --page: #000000;
    --card: #0a0a0a;
    --surf: #171717;
    --surf-2: #262626;
    --ink: #f5f5f5;
    --muted: #8c8c8c;
    --faint: #8c8c8c;
    --line: #262626;
    --acc: #2dd17f;
    --acc-bg: #0f2f22;
    --blue: #3b93ff;
    --blue-bg: #0f2540;
    --pink: #ff55b0;
    --pink-bg: #3a1229;
    --violet: #b9a2ff;
    --amber: #f5b04c;
    --elev-card: 0 1px 2px rgba(0, 0, 0, .28), 0 10px 24px -16px rgba(0, 0, 0, .55);
    --elev-sheet: 0 2px 6px rgba(0, 0, 0, .38), 0 14px 30px -14px rgba(0, 0, 0, .62);
  }
}
* { box-sizing: border-box; }
body {
  margin: 0;
  min-height: 100vh;
  background: var(--page);
  color: var(--ink);
  font-family: "Geist", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  font-size: 15px;
  line-height: 1.45;
  -webkit-font-smoothing: antialiased;
}
.vito-mono {
  font-family: "Geist Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-variant-numeric: tabular-nums;
}
.vito-shell {
  max-width: 640px;
  margin: 0 auto;
  padding: 16px 16px 36px;
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  gap: 16px;
}
.vito-browserbar {
  display: flex;
  align-items: center;
  gap: 9px;
  min-height: 44px;
  padding: 0 14px;
  border-radius: var(--shape-full);
  background: var(--surf);
  border: 1px solid var(--line);
  font-size: 13.5px;
  color: var(--muted);
  min-width: 0;
}
.vito-browserbar svg { width: 16px; height: 16px; color: var(--acc); flex: none; }
.vito-browserbar .url { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.vito-browserbar .url b { color: var(--ink); font-weight: 600; }
.vito-browserbar .noinstall {
  margin-left: auto;
  flex: none;
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: .03em;
  text-transform: uppercase;
  color: var(--acc);
  background: var(--acc-bg);
  padding: 4px 9px;
  border-radius: var(--shape-full);
}
.hero { padding: 6px 2px 0; }
.hero-kicker {
  font-size: 12.5px;
  font-weight: 650;
  letter-spacing: .04em;
  text-transform: uppercase;
  color: var(--pink);
  margin-bottom: 6px;
}
.hero h1 {
  margin: 0;
  font-size: 27px;
  font-weight: 700;
  letter-spacing: -.02em;
  line-height: 1.15;
}
.hero p {
  margin: 6px 0 0;
  font-size: 14px;
  color: var(--muted);
  line-height: 1.45;
}
.c-people {
  display: flex;
  align-items: center;
  gap: 11px;
  min-width: 0;
}
.av-stack { display: flex; flex: none; }
.avatar {
  flex: none;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: #ffffff;
  font-size: 12.5px;
  font-weight: 700;
  text-transform: uppercase;
  border: 2px solid var(--page);
}
.av-stack .avatar { margin-left: -9px; }
.av-stack .avatar:first-child { margin-left: 0; }
.c-people .who {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
  font-size: 13px;
  color: var(--muted);
  line-height: 1.35;
}
.c-people .who b { color: var(--ink); font-weight: 600; }
.vito-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  padding: 5px 11px;
  border-radius: var(--shape-full);
  background: var(--card);
  border: 1px solid var(--line);
  font-size: 12.5px;
  font-weight: 600;
  color: var(--muted);
  line-height: 1.3;
}
.vito-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--acc);
  flex: none;
  animation: vitoPulse 1.8s ease-in-out infinite;
}
@keyframes vitoPulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: .45; transform: scale(.8); }
}
.vito-card {
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--shape-lg);
  padding: 20px;
  box-shadow: var(--elev-card);
}
.identity { padding: 13px 14px; }
.identity .id-top { display: flex; align-items: center; gap: 11px; min-width: 0; }
.identity .grow { flex: 1; min-width: 0; }
.identity b { display: block; font-size: 14.5px; line-height: 1.3; }
.identity .sub { display: block; font-size: 12.5px; color: var(--muted); line-height: 1.35; }
.id-form {
  display: none;
  margin-top: 12px;
  gap: 10px;
}
.guest-prompt.open .id-form { display: grid; }
.id-form .row { display: flex; gap: 8px; flex-wrap: wrap; }
.id-input {
  flex: 1;
  min-width: 0;
  min-height: 44px;
  padding: 0 15px;
  border-radius: var(--shape-full);
  border: 1px solid var(--line);
  background: var(--surf);
  color: var(--ink);
  font: inherit;
  font-size: 14px;
  outline: none;
}
.id-input::placeholder { color: var(--muted); opacity: .85; }
.id-input:focus { border-color: var(--pink); }
.vito-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 44px;
  border: 0;
  border-radius: var(--shape-full);
  padding: 0 18px;
  font-family: inherit;
  font-size: 14px;
  font-weight: 650;
  cursor: pointer;
  text-decoration: none;
  background: var(--ink);
  color: var(--card);
  white-space: nowrap;
}
.vito-btn-sec {
  background: var(--surf);
  color: var(--ink);
  border: 1px solid var(--line);
}
.vito-btn:focus-visible, .id-input:focus-visible, .vito-btn:focus-visible {
  outline: 3px solid var(--blue);
  outline-offset: 2px;
}
.vito-frame {
  border: 1.5px solid var(--line);
  border-radius: var(--shape-lg);
  overflow: hidden;
  background: var(--card);
  box-shadow: var(--elev-card);
}
.vito-frame-bar {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 11px 14px;
  background: var(--surf);
  border-bottom: 1px solid var(--line);
  font-size: 14px;
  font-weight: 600;
  min-width: 0;
}
.vito-frame-bar .dots { display: flex; gap: 5px; flex: none; }
.vito-frame-bar .dots i {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--surf-2);
  display: block;
}
.vito-frame-bar .dots i:first-child { background: var(--pink); }
.vito-frame-bar .title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.vito-frame-bar .meta { font-size: 11.5px; color: var(--muted); font-weight: 500; flex: none; }
.ask-wrap {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 10px;
}
.vito-reply {
  width: 100%;
  padding: 13px 15px;
  border-radius: 16px;
  background: var(--pink-bg);
  border: 1px solid transparent;
  font-size: 14px;
  line-height: 1.45;
  display: none;
  color: var(--ink);
}
.invite-card {
  padding: 16px;
  border-radius: var(--shape-lg);
  background: var(--card);
  border: 1.5px dashed var(--line);
  display: flex;
  gap: 13px;
  align-items: flex-start;
}
.invite-card.hidden { display: none; }
.invite-card svg { flex: none; width: 48px; height: 48px; }
.invite-card .grow { flex: 1; min-width: 0; }
.invite-card b { display: block; font-size: 15px; line-height: 1.3; }
.invite-card p { margin: 4px 0 0; font-size: 13px; color: var(--muted); line-height: 1.45; }
.invite-acts { display: flex; gap: 8px; margin-top: 12px; flex-wrap: wrap; }
.invite-acts .vito-btn { min-height: 42px; font-size: 13.5px; padding: 0 15px; }
.vito-scrim {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, .48);
  display: none;
  align-items: flex-end;
  justify-content: center;
  z-index: 50;
  padding: 16px;
}
.vito-scrim.open { display: flex; }
.vito-sheet {
  position: relative;
  width: 100%;
  max-width: 520px;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 30px;
  padding: 22px;
  color: var(--ink);
  text-align: center;
  box-shadow: var(--elev-sheet);
}
.vito-sheet::before {
  content: "";
  display: block;
  width: 42px;
  height: 5px;
  border-radius: 3px;
  background: var(--surf-2);
  margin: 0 auto 14px;
}
.vito-sheet h3 { margin: 10px 0 6px; font-size: 20px; letter-spacing: -.01em; }
.vito-sheet p { margin: 0 0 16px; font-size: 14px; color: var(--muted); line-height: 1.45; }
.vito-foot {
  margin-top: auto;
  padding-top: 12px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 12px;
  color: var(--muted);
}
.vito-foot a { color: var(--muted); text-decoration: none; font-weight: 500; }
@media (max-width: 420px) {
  .hero h1 { font-size: 24px; }
  .vito-shell { padding: 14px 14px 30px; }
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: .01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: .01ms !important;
  }
}
`
