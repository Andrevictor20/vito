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
// espelhando tokens.ts (Light + Dark automático via prefers-color-scheme, tipografia Geist + Geist Mono).
const WebDesignSystemCSS = `
:root {
  --page: #efefef;
  --card: #ffffff;
  --surf: #f4f4f5;
  --ink: #0a0a0a;
  --muted: #52525b;
  --line: #e4e4e7;
  --acc: #0aa55c;
  --acc-bg: #e3f6ec;
  --blue: #0a7cff;
  --blue-bg: #e6f1ff;
}
@media (prefers-color-scheme: dark) {
  :root {
    --page: #0a0a0a;
    --card: #171717;
    --surf: #1f1f22;
    --ink: #f5f5f5;
    --muted: #a1a1aa;
    --line: #27272a;
    --acc: #2dd17f;
    --acc-bg: #0f2f22;
    --blue: #3b93ff;
    --blue-bg: #0f2540;
  }
}
* { box-sizing: border-box; }
body {
  margin: 0;
  min-height: 100vh;
  background: var(--page);
  color: var(--ink);
  font-family: "Geist", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  -webkit-font-smoothing: antialiased;
}
.vito-mono {
  font-family: "Geist Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-variant-numeric: tabular-nums;
}
.vito-shell {
  max-width: 640px;
  margin: 0 auto;
  padding: 18px 16px 36px;
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  gap: 16px;
}
.vito-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.vito-brand {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-weight: 700;
  font-size: 16px;
  letter-spacing: -0.04em;
}
.vito-live {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 11px;
  border-radius: 999px;
  background: var(--card);
  border: 1px solid var(--line);
  font-size: 12px;
  font-weight: 500;
  color: var(--muted);
}
.vito-dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: var(--acc);
}
.vito-card {
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 22px;
  padding: 20px;
}
.vito-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  border: 0;
  border-radius: 999px;
  padding: 11px 18px;
  font-family: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  text-decoration: none;
  background: var(--ink);
  color: var(--card);
}
.vito-btn-sec {
  background: var(--surf);
  color: var(--ink);
  border: 1px solid var(--line);
}
.vito-foot {
  margin-top: auto;
  padding-top: 12px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 12px;
  color: var(--muted);
}
.vito-foot a {
  color: var(--muted);
  text-decoration: none;
  font-weight: 500;
}
`
