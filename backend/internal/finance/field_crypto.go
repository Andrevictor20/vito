package finance

import (
	"database/sql"
	"strings"

	"github.com/andrevmp/vito/backend/internal/platform/crypto"
)

const financeEncPrefix = "enc:v1:"

// decryptFinanceField decifra campos marcados com `enc:v1:`. Dados em texto
// claro são devolvidos diretamente.
func decryptFinanceField(encKey, raw string) string {
	if !strings.HasPrefix(raw, financeEncPrefix) || encKey == "" {
		return raw
	}
	plain, err := crypto.Decrypt(strings.TrimPrefix(raw, financeEncPrefix), encKey)
	if err != nil {
		return raw
	}
	return plain
}

// DecryptLegacyEncryptedFinanceRows normaliza eventuais linhas cifradas com
// `enc:v1:` nas tabelas financeiras para manter compatibilidade total com
// queries SQL de agrupamento (assinaturas, calendário e analytics).
func DecryptLegacyEncryptedFinanceRows(db *sql.DB, encKey string) {
	if db == nil || encKey == "" {
		return
	}
	type colTarget struct {
		table string
		cols  []string
	}
	targets := []colTarget{
		{table: "finance_connections", cols: []string{"institution_name"}},
		{table: "finance_accounts", cols: []string{"institution_name", "name"}},
		{table: "finance_transactions", cols: []string{"description", "clean_merchant_name"}},
		{table: "finance_recurring_bills", cols: []string{"title", "merchant_name"}},
	}
	for _, tgt := range targets {
		for _, col := range tgt.cols {
			rows, err := db.Query(`SELECT id, ` + col + ` FROM ` + tgt.table + ` WHERE ` + col + ` LIKE 'enc:v1:%'`)
			if err != nil {
				continue
			}
			type pair struct{ id, plain string }
			var updates []pair
			for rows.Next() {
				var id, raw string
				if err := rows.Scan(&id, &raw); err == nil {
					if dec := decryptFinanceField(encKey, raw); dec != raw {
						updates = append(updates, pair{id: id, plain: dec})
					}
				}
			}
			_ = rows.Close()
			for _, u := range updates {
				_, _ = db.Exec(`UPDATE `+tgt.table+` SET `+col+` = ? WHERE id = ?`, u.plain, u.id)
			}
		}
	}
}
