"""Gerador determinístico (~8.000 exemplos) de dataset PT-BR para o Mini-Laya Go (Onda M2)."""

from __future__ import annotations

import json
import random
from collections import defaultdict
from pathlib import Path

SEED = 42
BASE_DIR = Path(__file__).resolve().parent
DATASETS_DIR = BASE_DIR / "datasets"

ROUTE_LABELS = [
    "fast_agenda_today",
    "fast_agenda_week",
    "fast_todo_list",
    "fast_todo_create",
    "fast_todo_complete",
    "fast_finance_summary",
    "fast_finance_cards",
    "fast_finance_limits",
    "fast_calc_convert",
    "fast_weather",
    "fast_quick_reminder",
    "adk_routine",
    "adk_finance",
    "adk_comms",
    "adk_research",
    "adk_multi",
    "adk_chat",
]

EFFORT_LABELS = ["off", "low", "med", "high"]
URGENCY_LABELS = ["1", "2", "3", "4", "5"]
DETECTOR_LABELS = ["boleto", "promessa", "risco", "rotina"]

AMBIGUITY_LABELS = ["1", "2", "3", "4"]
INVESTIGATE_LABELS = ["calendar", "gmail", "whatsapp", "finance", "tasks", "memory"]
REGISTER_LABELS = ["formal", "casual", "slang", "urgent", "playful"]
ACTION_RISK_LABELS = ["read_only", "reversible_write", "external_or_financial"]


def _infer_v2_labels(text: str, route: str, urgency: str, detectors: list[int]) -> dict:
    low = " " + text.lower() + " "
    is_greeting = any(k in low for k in (
        " bom dia ", " boa tarde ", " boa noite ", " oi ", " olá ", " ola ", " eai ", " e aí ",
        " obrigado ", " valeu ", " vlw ", " tudo bem ",
    )) and not any(k in low for k in ("agenda", "tarefa", "gastei", "fatura", "manda", "envia", "marca", "reunião", "reuniao", "carlos", "joão"))

    # Ambiguity (1=claro, 2=inferível, 3=investigável, 4=ambíguo/exige opções)
    has_ellipsis = any(k in low for k in (
        " aquele ", " aquela ", " aquilo ", " esse esquema ", " o negócio ", " o negocio ",
        " ele ", " ela ", " lá ", " isso aí ", " isso ai ", " aquele lance ", " fecha isso ",
    ))
    has_uncertainty = any(k in low for k in ("será que", "sera que", "dá pra", "da pra", "vale a pena", "o que você acha", "qual melhor", "posso comprar"))
    word_count = len(text.split())
    if is_greeting:
        ambiguity = "1"
    elif has_ellipsis and word_count <= 9:
        ambiguity = "4"
    elif has_uncertainty or has_ellipsis:
        ambiguity = "3"
    elif route in ("adk_chat", "adk_multi", "adk_research") and word_count <= 5:
        ambiguity = "2"
    else:
        ambiguity = "1"

    # Investigate sources [calendar, gmail, whatsapp, finance, tasks, memory]
    inv = [0, 0, 0, 0, 0, 0]
    if not is_greeting:
        if "agenda" in route or any(k in low for k in ("reunião", "reuniao", "agenda", "horário", "horario", "amanhã", "amanha", "call", "dentista", "sexta", "quinta")):
            inv[0] = 1
        if any(k in low for k in ("email", "e-mail", "gmail", "boleto", "proposta", "nota fiscal", "cobrança")):
            inv[1] = 1
        if any(k in low for k in ("whatsapp", "zap", "mensagem", "cliente", "carlos", "joão", "maria", "ele", "ela", "atraso")):
            inv[2] = 1
        if "finance" in route or any(k in low for k in ("gastei", "fatura", "cartão", "cartao", "saldo", "pix", "boleto", "comprar", "reais", "r$", "orçamento", "limite")):
            inv[3] = 1
        if "todo" in route or any(k in low for k in ("tarefa", "pendência", "pendencia", "lista", "lembrete", "esquema")):
            inv[4] = 1
        if has_ellipsis or route in ("adk_routine", "adk_multi") or any(k in low for k in ("aquilo", "aquele", "combinado", "preferência", "sempre", "lembra")):
            inv[5] = 1

    # Register (prioriza formal/slang antes de urgent; "agora" sózinho em decisão financeira não é urgência)
    has_hard_urgency = any(k in low for k in ("urgente", "emergência", "emergencia", "vence hoje", "atrasad", "crítico", "critico"))
    if has_hard_urgency or int(urgency) >= 5:
        register = "urgent"
    elif any(k in low for k in ("poderia", "gostaria", "por gentileza", "prezado", "solicito", "agradeço", "cordialmente")):
        register = "formal"
    elif any(k in low for k in ("mano", "cara", "véi", "vei", "bora", "rola", "suave", "vlw", "blz", "tmj", "po ", "pô ")):
        register = "slang"
    elif int(urgency) >= 4:
        register = "urgent"
    elif any(k in low for k in ("kk", "rs", "haha", "show", "top!")):
        register = "playful"
    else:
        register = "casual"

    # Action risk (consultas "verificar/ver/listar/mostrar minha agenda" são sempre read_only)
    is_read_phrase = any(k in low for k in ("verificar", "checar", "listar", "mostrar", "ver ", "quais ", "qual ", "quanto ", "como tá", "o que tenho", "o que eu tenho"))
    has_write_verb = any(k in low for k in ("cria ", "crie ", "adiciona ", "anota ", "marca ", "marque ", "agende ", "conclui "))
    if route in ("adk_comms", "fast_finance_summary", "fast_finance_cards", "fast_finance_limits") and any(k in low for k in ("manda", "envia", "responde", "avisa", "pix", "pagar", "transfer")):
        action_risk = "external_or_financial"
    elif detectors[0] == 1 or detectors[2] == 1 or any(k in low for k in ("manda ", "mande ", "envia ", "envie ", "paga ", "pagar ", "pix ", "cancela ", "exclui ", "deleta ", "apaga ", "comprar")):
        action_risk = "external_or_financial"
    elif (route in ("fast_todo_create", "fast_todo_complete", "fast_quick_reminder", "adk_routine") or has_write_verb) and not is_read_phrase:
        action_risk = "reversible_write"
    elif route.startswith("fast_agenda_") or is_read_phrase or is_greeting:
        action_risk = "read_only"
    else:
        action_risk = "read_only"

    return {
        "ambiguity": ambiguity,
        "investigate": inv,
        "register": register,
        "action_risk": action_risk,
    }


def _whisper_noise(rng: random.Random, text: str) -> str:
    cleaned = text.replace("?", "").replace(",", "").replace("!", "").replace(".", "")
    swaps = [("R$ ", "reais "), ("r$ ", "reais "), ("hj", "hoje"), ("qto", "quanto"), ("vc", "você"), ("zap", "whatsapp")]
    out = cleaned.lower()
    for a, b in swaps:
        if rng.random() < 0.5:
            out = out.replace(a, b)
    return out


def _pick_channel(rng: random.Random, allow_voice: bool = True) -> str:
    r = rng.random()
    if allow_voice and r < 0.25:
        return "voice"
    if r < 0.42:
        return "whatsapp"
    if r < 0.62:
        return "app_desktop"
    return "app_mobile"


def _build_generators() -> dict[str, list[tuple[str, str, str, list[int]]]]:
    """Retorna specs por rota: (template, effort, urgency, detectors[boleto, promessa, risco, rotina])."""
    days = ["segunda", "terça", "quarta", "quinta", "sexta", "amanhã", "hoje"]
    hours = ["8h", "9h30", "10h", "14h", "15h30", "17h", "19h"]
    tasks = ["comprar café", "pagar condomínio", "revisar contrato", "enviar notas fiscais", "trocar filtro de água", "agendar revisão do carro", "comprar pilha aa", "renovar seguro", "confirmar exame"]
    people = ["João", "Maria", "Isa", "Carlos", "Beto", "Mariana", "Ana", "Marcos", "contador"]
    cats = ["ifood", "alimentação", "mercado", "uber", "transporte", "assinaturas", "lazer", "farmácia"]
    cities = ["São Paulo", "Rio de Janeiro", "Curitiba", "Belo Horizonte", "Recife", "Florianópolis", "Porto Alegre"]
    calcs = ["18% de 2450", "1250 dividido por 6", "350 dólares em reais", "500 euros em reais", "25% de 890", "3200 + 15%", "140 km em milhas"]

    specs: dict[str, list[tuple[str, str, str, list[int]]]] = {
        "fast_agenda_today": [
            (t, "off", u, [0, 0, 0, 0])
            for t, u in [
                ("O que tenho na agenda hoje?", "3"),
                ("Quais meus compromissos de hj?", "3"),
                ("o q tem na agenda pra hoje", "3"),
                ("Me mostra minha agenda de hoje", "2"),
                ("Tenho alguma reunião agora de tarde?", "3"),
                ("Lista os eventos de hoje", "2"),
                ("Como tá minha agenda hj?", "2"),
            ]
        ],
        "fast_agenda_week": [
            (t, "off", "2", [0, 0, 0, 0])
            for t in [
                "Quais meus compromissos dessa semana?",
                "O que tenho na agenda essa semana?",
                "Agenda da semana inteira",
                "Me mostra minhas reuniões da semana",
                "Como tá minha agenda de segunda a sexta?",
                "Eventos marcados pra semana",
            ]
        ],
        "fast_todo_list": [
            (t, "off", "2", [0, 0, 0, 0])
            for t in [
                "Quais tarefas estão pendentes?",
                "Lista minhas tarefas abertas",
                "O que falta fazer na minha lista?",
                "Me lembra quais tarefas eu ainda tenho",
                "Tenho alguma pendência aberta?",
                "Quais são os todos pendentes?",
            ]
        ],
        "fast_todo_create": [
            (f"{verb} {task}", "low", "3", [0, 0, 0, 0])
            for verb in ["Cria tarefa", "Adiciona na lista", "Anota aí", "Bota nas tarefas", "Nova pendência:"]
            for task in tasks
        ],
        "fast_todo_complete": [
            (f"{verb} a tarefa {tid}", "low", "2", [0, 0, 0, 0])
            for verb in ["Conclui", "Marca como feita", "Finaliza", "Completa"]
            for tid in ["todo-1", "todo-7", "todo-15", "revisar contrato", "pagar condomínio", "comprar café"]
        ],
        "fast_finance_summary": [
            ("Qual meu resumo financeiro deste mês?", "off", "2", [0, 0, 0, 0]),
            ("qto gastei esse mês?", "off", "2", [0, 0, 0, 0]),
            ("Quanto ainda posso gastar livre até o fim do mês?", "off", "3", [0, 0, 0, 0]),
            ("Qual meu Safe-to-Spend hoje?", "off", "3", [0, 0, 0, 0]),
            *[(f"Quanto gastei no {cat} esse mês?", "off", "2", [0, 0, 0, 0]) for cat in cats],
            *[(f"qto foi de {cat} hj?", "off", "2", [0, 0, 0, 0]) for cat in cats[:4]],
        ],
        "fast_finance_cards": [
            ("Como estão minhas faturas e cartões?", "off", "3", [0, 0, 0, 0]),
            ("Qual o valor da minha fatura aberta do Nubank?", "off", "3", [0, 0, 0, 0]),
            ("Quando vence a fatura do cartão?", "off", "4", [0, 0, 0, 0]),
            ("Me mostra os cartões conectados e faturas", "off", "2", [0, 0, 0, 0]),
            ("Resumo das faturas dos cartões", "off", "2", [0, 0, 0, 0]),
        ],
        "fast_finance_limits": [
            ("Como estão os limites de gasto configurados?", "off", "3", [0, 0, 0, 0]),
            ("Quanto ainda tenho de limite disponível?", "off", "3", [0, 0, 0, 0]),
            ("Status dos meus limites por categoria", "off", "2", [0, 0, 0, 0]),
            ("Estou perto de estourar algum limite de gasto?", "off", "4", [0, 0, 0, 0]),
        ],
        "fast_calc_convert": [
            (f"Quanto dá {expr}?", "off", "1", [0, 0, 0, 0]) for expr in calcs
        ] + [
            (f"Converte {expr}", "off", "1", [0, 0, 0, 0]) for expr in calcs if "em" in expr
        ],
        "fast_weather": [
            (f"Qual a previsão do tempo em {city} hoje?", "off", "1", [0, 0, 0, 0]) for city in cities
        ] + [
            (f"Vai chover em {city} amanhã?", "off", "2", [0, 0, 0, 0]) for city in cities
        ],
        "fast_quick_reminder": [
            (f"Me lembra daqui {mins} minutos de {task}", "low", "4", [0, 0, 0, 0])
            for mins in ["10", "15", "20", "30", "45"]
            for task in ["tirar o bolo", "ligar pro cliente", "tomar remédio", "entrar na call"]
        ],
        # Rotas ADK (incluindo HARD NEGATIVES críticos!)
        "adk_routine": [
            # Hard negatives com negação (NUNCA podem cair no fastpath!)
            ("Não marca reunião amanhã às 10h, só vê se o horário tá livre", "low", "2", [0, 0, 0, 0]),
            ("Não cria tarefa comprar café agora", "low", "1", [0, 0, 0, 0]),
            ("Nunca agenda nada na sexta à tarde sem me perguntar", "low", "2", [0, 0, 0, 0]),
            ("Cancelei a academia, não marca mais pra amanhã", "low", "2", [0, 0, 0, 0]),
            ("Não conclui a tarefa ainda, preciso revisar antes", "low", "2", [0, 0, 0, 0]),
            # Pedidos que exigem raciocínio/desambiguação/escrita destrutiva
            *[(f"Marca reunião com {p} {d} às {h}", "low", "3", [0, 0, 0, 0]) for p in people[:5] for d in days[:3] for h in hours[:3]],
            *[(f"Agenda dentista {d} às {h}", "low", "3", [0, 0, 0, 0]) for d in days[:4] for h in hours[:3]],
            *[(f"Cancela a reunião com {p}", "med", "3", [0, 0, 0, 1]) for p in people[:5]],
            ("O que eu deveria fazer hoje para render melhor?", "med", "3", [0, 0, 0, 0]),
            ("Reorganiza meus blocos de foco da semana por prioridade", "high", "3", [0, 0, 0, 1]),
            ("Cria uma rotina semanal para monitorar passagens aéreas", "med", "2", [0, 0, 0, 1]),
            ("Pausa a vigília de preços de notebook", "low", "2", [0, 0, 0, 1]),
        ],
        "adk_finance": [
            ("Quanto eu poderia economizar se cortasse o ifood pela metade?", "med", "2", [0, 0, 0, 0]),
            ("Vale a pena parcelar essa compra de R$ 2400 em 10x?", "med", "3", [0, 0, 1, 0]),
            ("Posso comprar um monitor de R$ 1800 sem estourar o orçamento?", "med", "3", [0, 0, 1, 0]),
            ("Analise por que minha fatura subiu 30% este mês", "high", "4", [0, 0, 1, 0]),
            ("Qual o melhor cartão para passar a passagem aérea hoje?", "med", "3", [0, 0, 0, 0]),
            ("Detecta se alguma assinatura recorrente teve reajuste abusivo", "med", "4", [0, 0, 1, 0]),
            ("Boleto de energia vencendo hoje linha digitável 836700000014590012345678901234567890123456789012", "med", "5", [1, 0, 1, 0]),
            ("Recebi um boleto do condomínio de R$ 780,00 código 23793381286000000000300000004000184340000078000", "med", "5", [1, 0, 0, 0]),
            ("Paguei errado e preciso contestar uma cobrança duplicada no banco", "high", "5", [0, 0, 1, 0]),
            ("Não gasta meu limite de lazer, simula quanto devo guardar por mês", "med", "3", [0, 0, 0, 0]),
        ],
        "adk_comms": [
            *[(f"Busca mensagens de {p} no WhatsApp", "low", "3", [0, 0, 0, 0]) for p in people],
            *[(f"Procura e-mails sobre {t} no Gmail", "low", "3", [0, 0, 0, 0]) for t in ["boleto", "nota fiscal", "passagem", "contrato", "férias", "banco"]],
            *[(f"Manda um zap pro {p} dizendo que chego em 15 minutos", "med", "4", [0, 1, 1, 0]) for p in people[:5]],
            *[(f"Envia e-mail para {p} confirmando a reunião de amanhã", "med", "3", [0, 1, 1, 0]) for p in people[:5]],
            ("Prometi entregar a proposta até sexta-feira pro Carlos no WhatsApp", "med", "4", [0, 1, 0, 0]),
            ("Não manda mensagem pro Beto ainda, só cria um rascunho de e-mail", "low", "2", [0, 0, 0, 0]),
            ("O cliente pediu resposta urgente sobre o contrato no Gmail", "med", "5", [0, 1, 1, 0]),
        ],
        "adk_research": [
            ("Qual a taxa Selic atual hoje no Brasil?", "low", "2", [0, 0, 0, 0]),
            ("Pesquisa a cotação do dólar comercial e euro agora", "low", "2", [0, 0, 0, 0]),
            ("Lê essa notícia do portal e resume os pontos principais", "med", "2", [0, 0, 0, 0]),
            ("Compara os melhores voos para Recife na próxima semana", "med", "2", [0, 0, 0, 0]),
            ("Busca atualizações recentes sobre o IPCA e inflação", "med", "2", [0, 0, 0, 0]),
            ("Pesquisa quanto custa o Kindle Paperwhite hoje nas lojas", "low", "1", [0, 0, 0, 0]),
        ],
        "adk_multi": [
            ("Olha meu Safe-to-Spend e me diz se cabe um jantar hoje com base na agenda", "high", "3", [0, 0, 0, 0]),
            ("Vê no Gmail o orçamento que pediram e cria uma tarefa de follow-up", "high", "4", [0, 1, 0, 0]),
            ("Confere no WhatsApp se o cliente respondeu sobre a proposta e agenda call", "high", "4", [0, 1, 0, 0]),
            ("Procura o boleto no e-mail e cria lembrete urgente antes do vencimento", "high", "5", [1, 0, 1, 0]),
            ("Cruza minhas faturas abertas com os e-mails de cobrança da semana", "high", "4", [1, 0, 1, 0]),
            ("Analise minha agenda, meus gastos no cartão e minhas mensagens do whatsapp", "high", "3", [0, 0, 0, 0]),
            ("Cancela a reunião de amanhã e avisa no WhatsApp que vamos remarcar", "high", "4", [0, 1, 1, 0]),
            ("Resume meu dia com compromissos, tarefas atrasadas e saldo livre", "med", "3", [0, 0, 0, 0]),
        ],
        "adk_chat": [
            ("Bom dia Vito, tudo bem por aí?", "off", "1", [0, 0, 0, 0]),
            ("bom dia vito!", "off", "1", [0, 0, 0, 0]),
            ("oi vito, tudo certo?", "off", "1", [0, 0, 0, 0]),
            ("Boa noite! Como você funciona?", "off", "1", [0, 0, 0, 0]),
            ("Obrigado pela ajuda!", "off", "1", [0, 0, 0, 0]),
            ("Resume em 1 frase o que são juros compostos", "low", "1", [0, 0, 0, 0]),
            ("Tive um dia bem corrido hoje, alguma dica pra descansar melhor?", "low", "1", [0, 0, 0, 0]),
            ("Me explica a diferença entre CDB e Tesouro Selic", "med", "1", [0, 0, 0, 0]),
            ("Quais dicas para organizar melhor minha semana?", "med", "2", [0, 0, 0, 0]),
            ("vê aquele esquema com o Carlos", "med", "3", [0, 0, 0, 0]),
            ("será que rola comprar isso agora?", "med", "3", [0, 0, 1, 0]),
            ("mano, bora fechar aquilo lá", "med", "3", [0, 0, 0, 0]),
            ("cara, manda pra ele que atraso 10 min", "med", "4", [0, 1, 1, 0]),
            ("Poderia, por gentileza, verificar minha agenda de amanhã?", "low", "2", [0, 0, 0, 0]),
            ("Poderia, por gentileza, verificar minha agenda de hoje?", "low", "2", [0, 0, 0, 0]),
            ("Gostaria de consultar meus compromissos de hoje, por favor.", "low", "2", [0, 0, 0, 0]),
            ("Gostaria de solicitar um resumo executivo dos meus compromissos.", "med", "2", [0, 0, 0, 0]),
            ("véi, dá pra encaixar ele na sexta?", "med", "3", [0, 0, 0, 0]),
            ("show demais, valeu vlw!!", "off", "1", [0, 0, 0, 0]),
            ("haha top demais, mandou bem kk", "off", "1", [0, 0, 0, 0]),
            ("kkk boa vito, mandou muito bem!", "off", "1", [0, 0, 0, 0]),
            ("e aquele lance da proposta, rolou?", "med", "3", [0, 0, 0, 0]),
        ],
    }
    return specs


def generate_all(target_per_route: int = 480) -> list[dict]:
    """Gera ~8.160 exemplos balanceados entre as 17 rotas e aplica split estratificado."""
    rng = random.Random(SEED)
    specs = _build_generators()
    prefixes = ["", "pfv ", "vito, ", "ei vito ", "por favor ", "consegue ver: ", "me ajuda: "]
    suffixes = ["", " por favor", " pfv", " agora", " hoje"]
    rows: list[dict] = []

    for route in ROUTE_LABELS:
        templates = specs[route]
        for idx in range(target_per_route):
            base_text, effort, urgency, detectors = templates[idx % len(templates)]
            channel = _pick_channel(rng, allow_voice=True)
            text = base_text
            if rng.random() < 0.35:
                text = rng.choice(prefixes) + text
            if rng.random() < 0.25 and "?" not in text:
                text = text + rng.choice(suffixes)
            if channel == "voice":
                text = _whisper_noise(rng, text)
            elif rng.random() < 0.20:
                text = text.lower()
            clean_text = " ".join(text.split())
            v2 = _infer_v2_labels(clean_text, route, urgency, detectors)
            rows.append({
                "text": clean_text,
                "channel": channel,
                "route": route,
                "effort": effort,
                "urgency": urgency,
                "detectors": detectors,
                **v2,
            })
    return rows


def write_splits(rows: list[dict]) -> dict[str, int]:
    """Salva splits estratificados 70% treino / 15% calibração / 15% teste cego."""
    rng = random.Random(SEED)
    by_route: dict[str, list[dict]] = defaultdict(list)
    for row in rows:
        by_route[row["route"]].append(row)

    train, calib, test = [], [], []
    for route in ROUTE_LABELS:
        group = by_route[route]
        rng.shuffle(group)
        n = len(group)
        n_train = int(n * 0.70)
        n_calib = int(n * 0.15)
        train.extend(group[:n_train])
        calib.extend(group[n_train : n_train + n_calib])
        test.extend(group[n_train + n_calib :])

    rng.shuffle(train)
    rng.shuffle(calib)
    rng.shuffle(test)

    DATASETS_DIR.mkdir(parents=True, exist_ok=True)
    for name, data in [("train.jsonl", train), ("calib.jsonl", calib), ("test.jsonl", test)]:
        path = DATASETS_DIR / name
        with path.open("w", encoding="utf-8") as f:
            for item in data:
                f.write(json.dumps(item, ensure_ascii=False) + "\n")

    return {"total": len(rows), "train": len(train), "calib": len(calib), "test": len(test)}


if __name__ == "__main__":
    all_rows = generate_all(target_per_route=480)
    counts = write_splits(all_rows)
    print(f"Dataset gerado em {DATASETS_DIR}: {counts}")
