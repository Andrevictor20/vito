# Rotinas (Acompanhamentos, Automações e Ações do Vito)

## O que é
Aba **Rotinas** (ícone **Sparkles** na dock de 4 abas: `Vito · Planos · Finanças · Rotinas`). Concentra monitoramentos autônomos e automações proativas baseadas no motor ADK — passagens aéreas, editais, ofertas, boletos/faturas, follow-ups de mensagens e prazos — além do bloco contextual **Ações do Vito** com aprovações e pendências detectadas.

## Como funciona na V2 (Plano 13)
- **Visual limpo sem mini-mascotes:** cada rotina exibe o `RoutineIconBadge` com ícone e cor semântica da categoria, frequência, resumo do objetivo, apps conectados e status/HITL inline.
- **Mascote centralizado no Chat:** o mascote do Vito (e sua personalização global no `MascotStudioModal` — *"Personalizar meu Vito"*) vive na tela inicial do Chat e em **Perfil › Aparência do Vito**, refletindo em todo o app.
- **Ações do Vito (Rotinas + Chat):** aprovações pendentes e itens capturados (WhatsApp, Gmail, Finanças) ficam acessíveis no topo de **Minhas rotinas** e por uma pílula discreta no Chat quando houver pendências, com ações de 1 toque (**Aprovar**, **Resolver com Vito**, **Dispensar**).
- **Catálogo organizado por filtros:** **Todos · Interesses · Finanças · Comunicação · Rotina & Projetos**.
- **Criar rotina:** toque em **+ Nova rotina** para criar do zero conversando com o Vito ou escolher um modelo pronto do catálogo.
- **Compatibilidade de API:** as rotas REST (`/api/v1/bots/*`, `/api/v1/todos/*`, `/api/v1/pending/*`) permanecem intactas no backend.
