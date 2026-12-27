package minilaya

import (
	"regexp"
	"strings"
	"unicode/utf8"
)

var (
	reClockHour   = regexp.MustCompile(`\b\d{1,2}\s?(?:h|:\d{2})\b`)
	reLongDigits  = regexp.MustCompile(`\d{10,}`)
	reAnyNumber   = regexp.MustCompile(`\d+`)
	reStripSep    = regexp.MustCompile(`[\s.\-]`)
	negationCues  = []string{"não ", "nao ", "nunca ", "jamais ", "parei ", "cancelei ", "desisti ", "nem ", "sem "}
	timeTodayCues = []string{"hj", "hoje", "agora", "nesse momento", "ainda hoje", "pra hoje"}
	timeTomCues   = []string{"amanhã", "amanha", "depois de amanhã", "depois de amanha"}
	timeWeekCues  = []string{"semana", "segunda", "terça", "terca", "quarta", "quinta", "sexta", "sábado", "sabado", "domingo", "seg ", "sex "}
	questionWords = []string{"qual", "quais", "quanto", "quantos", "qto", "quando", "onde", "como", "quem", "por que", "por quê", "será", "sera", "o que", "o q"}
	impCreate     = []string{"marca ", "marque ", "agenda ", "agende ", "cria ", "crie ", "adiciona ", "adicione ", "anota ", "anote ", "bota ", "bote ", "lembra ", "lembre "}
	impComplete   = []string{"conclui ", "conclua ", "finaliza ", "finalize ", "fecha ", "feche ", "marca como feita", "marque como feita", "complete ", "completa "}
	impDelSend    = []string{"cancela ", "cancele ", "exclui ", "exclua ", "apaga ", "apague ", "deleta ", "delete ", "manda ", "mande ", "envia ", "envie ", "responde ", "responda "}
	analyticalCue = []string{"analis", "planej", "compar", "economiz", "se cortasse", "vale a pena", "posso comprar", "melhor ", "por que", "por quê", "sugira", "sugest", "deveria", "prioriz", "estratég", "estrateg", "diagnost", "quanto posso"}
	multiConnCues = []string{" e depois ", " e cria ", " e crie ", " e agenda ", " e agende ", " e envia ", " e envie ", " e manda ", " e mande ", " e avisa ", " e veja ", " considerando "}
	financeCues   = []string{"gasto", "gastei", "fatura", "cartão", "cartao", "nubank", "itaú", "itau", "saldo", "safe-to-spend", "limite", "orçamento", "orcamento", "pix", "boleto", "banco", "ifood", "mercado", "dinheiro", "reais", "r$"}
	agendaCues    = []string{"agenda", "compromiss", "reunião", "reuniao", "call", "dentista", "médico", "medico", "academia", "almoço", "almoco", "horário", "horario", "evento"}
	todoCues      = []string{"tarefa", "pendência", "pendencia", "lista", "lembrete", "todo", "fazer", "comprar ", "pagar "}
	commsCues     = []string{"whatsapp", "zap", "e-mail", "email", "gmail", "mensagem", "recado", "avisa", "responde"}
	urgencyCues   = []string{"urgente", "agora", "imediato", "vencendo", "vence hoje", "atrasad", "atraso", "emergência", "emergencia", "crítico", "critico", "hoje", "daqui "}
	ellipsisCues  = []string{" ele ", " ela ", " aquilo ", " lá ", " la ", " esse esquema ", " aquele esquema ", " o negócio ", " o negocio ", " aquele lance ", " esse lance ", " isso aí ", " isso ai ", " fecha isso ", " manda pra ele ", " manda pra ela ", " aquele ", " aquela ", " disso ", " nisso "}
	slangCues     = []string{" mano ", " cara ", " véi ", " vei ", " bora ", " rola ", " suave ", " valeu ", " vlw ", " tá ", " ta ", " pra ", " blz ", " beleza ", " pfv ", " pls ", " kk", " rs", " fala ", " salve ", " e aí ", " eai ", " po ", " pô ", " tmj ", " show ", " top "}
	formalCues    = []string{" poderia ", " gostaria ", " por favor ", " por gentileza ", " prezado ", " solicito ", " gentileza ", " agradeço ", " agradeco ", " cordialmente ", " favor informar "}
	uncertainCues = []string{" será que ", " sera que ", " o que você acha ", " o que vc acha ", " dá pra ", " da pra ", " vale a pena ", " qual melhor ", " tô na dúvida ", " to na duvida ", " acho que ", " será q ", " sera q "}
)

// ExtractFeaturesPTBR extrai o vetor determinístico de 30 micro-features sintáticas e pragmáticas PT-BR.
func ExtractFeaturesPTBR(text, channel string) [NumFeatures]float32 {
	var feats [NumFeatures]float32
	trimmed := strings.TrimSpace(text)
	lower := " " + strings.ToLower(trimmed) + " "
	chLower := strings.ToLower(strings.TrimSpace(channel))

	if containsAnySubstr(lower, negationCues) {
		feats[0] = 1
	}
	if strings.Contains(lower, "r$") || strings.Contains(lower, "reais") || strings.Contains(lower, "real") {
		feats[1] = 1
	}
	if strings.Contains(lower, "%") || strings.Contains(lower, "por cento") {
		feats[2] = 1
	}
	if reAnyNumber.MatchString(lower) {
		feats[3] = 1
	}
	if reLongDigits.MatchString(reStripSep.ReplaceAllString(lower, "")) {
		feats[4] = 1
	}
	if containsAnySubstr(lower, timeTodayCues) {
		feats[5] = 1
	}
	if containsAnySubstr(lower, timeTomCues) {
		feats[6] = 1
	}
	if containsAnySubstr(lower, timeWeekCues) {
		feats[7] = 1
	}
	if reClockHour.MatchString(lower) {
		feats[8] = 1
	}
	if strings.Contains(lower, "?") {
		feats[9] = 1
	}
	if containsAnySubstr(lower, questionWords) {
		feats[10] = 1
	}
	if containsAnySubstr(lower, impCreate) {
		feats[11] = 1
	}
	if containsAnySubstr(lower, impComplete) {
		feats[12] = 1
	}
	if containsAnySubstr(lower, impDelSend) {
		feats[13] = 1
	}
	if containsAnySubstr(lower, analyticalCue) {
		feats[14] = 1
	}
	if containsAnySubstr(lower, multiConnCues) {
		feats[15] = 1
	}
	if containsAnySubstr(lower, financeCues) {
		feats[16] = 1
	}
	if containsAnySubstr(lower, agendaCues) {
		feats[17] = 1
	}
	if containsAnySubstr(lower, todoCues) {
		feats[18] = 1
	}
	if containsAnySubstr(lower, commsCues) {
		feats[19] = 1
	}
	if containsAnySubstr(lower, urgencyCues) {
		feats[20] = 1
	}

	lenNorm := float32(utf8.RuneCountInString(trimmed)) / 200.0
	if lenNorm > 1.0 {
		lenNorm = 1.0
	}
	feats[21] = lenNorm

	wordNorm := float32(len(strings.Fields(trimmed))) / 35.0
	if wordNorm > 1.0 {
		wordNorm = 1.0
	}
	feats[22] = wordNorm

	if strings.Contains(chLower, "voice") || strings.Contains(chLower, "whatsapp") {
		feats[23] = 1
	}
	// Normaliza pontuação para que gírias/vocativos seguidos de vírgula ("mano,", "cara,") casem com precisão.
	punctNorm := " " + strings.NewReplacer(",", " ", ".", " ", "!", " ", "?", " ", ";", " ", ":", " ").Replace(strings.ToLower(trimmed)) + " "
	if containsAnySubstr(punctNorm, ellipsisCues) {
		feats[24] = 1
	}
	if containsAnySubstr(punctNorm, slangCues) {
		feats[25] = 1
	}
	if containsAnySubstr(punctNorm, formalCues) {
		feats[26] = 1
	}
	if containsAnySubstr(punctNorm, uncertainCues) {
		feats[27] = 1
	}
	if strings.Contains(lower, "!") {
		feats[28] = 1
	}
	if len(strings.Fields(trimmed)) <= 5 {
		feats[29] = 1
	}

	return feats
}

func containsAnySubstr(haystack string, needles []string) bool {
	for _, n := range needles {
		if strings.Contains(haystack, n) {
			return true
		}
	}
	return false
}
