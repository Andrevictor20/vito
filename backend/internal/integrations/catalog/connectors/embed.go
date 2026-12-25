package connectors

import "embed"

// ConnectorFS embute todos os manifestos declarativos JSON no binário Go (zero arquivos externos).
//
//go:embed *.json
var ConnectorFS embed.FS
