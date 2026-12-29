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
// espelhando o Design System Vito v6 (Light + Dark automático via prefers-color-scheme,
// tipografia Inter + Geist Mono, superfícies tonais sem bordas pesadas e formas pill).
const WebDesignSystemCSS = `
:root {
  color-scheme: light dark;
  --page: #efefef;
  --card: #ffffff;
  --surf: #f4f4f5;
  --surf-2: #e6e6e9;
  --ink: #0a0a0a;
  --muted: #55555c;
  --faint: #76767e;
  --line: rgba(17, 17, 19, .08);
  --acc: #0aa55c;
  --acc-bg: #e3f6ec;
  --blue: #0a7cff;
  --blue-bg: #e6f1ff;
  --pink: #c2185b;
  --pink-bg: #fce0ec;
  --violet: #6543c4;
  --amber: #d98a00;
  --shape-lg: 22px;
  --shape-full: 999px;
  --elev-card: 0 1px 2px rgba(17, 17, 19, .05), 0 10px 24px -16px rgba(17, 17, 19, .16);
  --elev-sheet: 0 2px 6px rgba(17, 17, 19, .08), 0 14px 30px -14px rgba(17, 17, 19, .22);
}
@media (prefers-color-scheme: dark) {
  :root {
    --page: #0a0a0a;
    --card: #0a0a0a;
    --surf: #171717;
    --surf-2: #232326;
    --ink: #f5f5f7;
    --muted: #9a9aa2;
    --faint: #76767e;
    --line: rgba(255, 255, 255, .08);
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
html[data-theme="light"] {
  color-scheme: light;
  --page: #efefef;
  --card: #ffffff;
  --surf: #f4f4f5;
  --surf-2: #e6e6e9;
  --ink: #0a0a0a;
  --muted: #55555c;
  --faint: #76767e;
  --line: rgba(17, 17, 19, .08);
  --acc: #0aa55c;
  --acc-bg: #e3f6ec;
  --blue: #0a7cff;
  --blue-bg: #e6f1ff;
  --pink: #c2185b;
  --pink-bg: #fce0ec;
  --violet: #6543c4;
  --amber: #d98a00;
}
html[data-theme="dark"] {
  color-scheme: dark;
  --page: #0a0a0a;
  --card: #0a0a0a;
  --surf: #171717;
  --surf-2: #232326;
  --ink: #f5f5f7;
  --muted: #9a9aa2;
  --faint: #76767e;
  --line: rgba(255, 255, 255, .08);
  --acc: #2dd17f;
  --acc-bg: #0f2f22;
  --blue: #3b93ff;
  --blue-bg: #0f2540;
  --pink: #ff55b0;
  --pink-bg: #3a1229;
  --violet: #b9a2ff;
  --amber: #f5b04c;
}
html[data-theme="graphite"] {
  color-scheme: dark;
  --page: #171717;
  --card: #212121;
  --surf: #2f2f2f;
  --surf-2: #3a3a3d;
  --ink: #ececec;
  --muted: #b4b4b4;
  --faint: #8e8e8e;
  --line: rgba(255, 255, 255, .09);
  --acc: #2dd17f;
  --acc-bg: #0f2f22;
  --blue: #3b93ff;
  --blue-bg: #0f2540;
  --pink: #ff55b0;
  --pink-bg: #3a1229;
  --violet: #b9a2ff;
  --amber: #f5b04c;
}
* { box-sizing: border-box; }
body {
  margin: 0;
  min-height: 100dvh;
  background: var(--card);
  color: var(--ink);
  font-family: "Inter", "Geist", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  font-size: 15px;
  line-height: 1.45;
  -webkit-font-smoothing: antialiased;
}
.vito-mono {
  font-family: "Geist Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-variant-numeric: tabular-nums;
}
.vito-shell {
  max-width: 560px;
  margin: 0 auto;
  padding: 20px 16px 32px;
  display: flex;
  flex-direction: column;
  min-height: 100dvh;
  gap: 14px;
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
  font-weight: 600;
  color: var(--acc);
  background: var(--acc-bg);
  padding: 4px 10px;
  border-radius: var(--shape-full);
}
.hero { padding: 2px 2px 0; }
.hero-kicker {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--muted);
  margin-bottom: 4px;
}
.hero h1 {
  margin: 0;
  font-size: 26px;
  font-weight: 700;
  letter-spacing: -.025em;
  line-height: 1.15;
}
.hero p {
  margin: 5px 0 0;
  font-size: 14px;
  color: var(--muted);
  line-height: 1.45;
}
.c-people {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.av-stack { display: flex; flex: none; }
.avatar {
  flex: none;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: #ffffff;
  font-size: 11.5px;
  font-weight: 700;
  border: 2px solid var(--card);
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
  background: var(--surf);
  border: 0;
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
  background: var(--surf);
  border: 0;
  border-radius: 20px;
  padding: 14px 16px;
}
.identity { padding: 11px 14px; cursor: pointer; }
.identity .id-top { display: flex; align-items: center; gap: 10px; min-width: 0; }
.identity .grow { flex: 1; min-width: 0; }
.identity b { display: block; font-size: 14px; font-weight: 600; line-height: 1.3; }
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
  min-height: 42px;
  padding: 0 15px;
  border-radius: var(--shape-full);
  border: 0;
  background: var(--surf-2);
  color: var(--ink);
  font: inherit;
  font-size: 14px;
  outline: none;
}
.id-input::placeholder { color: var(--muted); opacity: .85; }
.id-input:focus { box-shadow: inset 0 0 0 1.5px var(--pink); }
.vito-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 40px;
  border: 0;
  border-radius: var(--shape-full);
  padding: 0 16px;
  font-family: inherit;
  font-size: 13.5px;
  font-weight: 600;
  cursor: pointer;
  text-decoration: none;
  background: var(--ink);
  color: var(--card);
  white-space: nowrap;
  -webkit-tap-highlight-color: transparent;
  transition: transform .14s cubic-bezier(.22, 1, .36, 1), opacity .14s ease;
}
.vito-btn:active, .identity:active { transform: scale(.97); }
@media (hover: hover) and (pointer: fine) {
  .vito-btn:hover { opacity: .88; }
}
.vito-btn-sec {
  background: var(--surf);
  color: var(--ink);
  border: 0;
}
.vito-btn:focus-visible, .id-input:focus-visible, .vito-btn:focus-visible {
  outline: 3px solid var(--blue);
  outline-offset: 2px;
}
.vito-frame {
  border: 0;
  border-radius: 22px;
  overflow: hidden;
  background: var(--surf);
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
  margin-top: 8px;
  padding-top: 14px;
  border-top: 1px solid var(--line);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12.5px;
  color: var(--muted);
}
.vito-foot a { color: var(--muted); text-decoration: none; font-weight: 600; }
.vito-theme-seg {
  display: inline-flex;
  gap: 2px;
  padding: 2px;
  border-radius: 999px;
  background: var(--surf);
}
.vito-theme-seg button {
  border: 0;
  background: none;
  color: var(--muted);
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  padding: 4px 9px;
  border-radius: 999px;
  cursor: pointer;
}
.vito-theme-seg button.on {
  background: var(--ink);
  color: var(--card);
}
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
