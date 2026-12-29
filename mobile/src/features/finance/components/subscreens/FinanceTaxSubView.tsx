import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Share, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../../../context/ThemeContext';
import { tabularNumbers } from '../../../../theme/tokens';
import { CountUpText, StaggerItem } from '../../../../theme/vitoMotion';
import { api } from '../../../../services/api';
import { copyToClipboard } from '../../../../utils/device/clipboard';
import { formatBRL, maskBRL } from '../../utils/financeHelpers';
import type { FinanceTaxSummary } from '../../types/finance';
import { subScreenStyles as styles } from './financeSubScreenStyles';

interface FinanceTaxSubViewProps {
  isPrivacyHidden: boolean;
  onAskVito: (prompt: string) => void;
}

export const FinanceTaxSubView: React.FC<FinanceTaxSubViewProps> = ({
  isPrivacyHidden,
  onAskVito,
}) => {
  const { colors } = useTheme();
  const [year, setYear] = useState(new Date().getFullYear());
  const [summary, setSummary] = useState<FinanceTaxSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [exportMsg, setExportMsg] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    void api.finance
      .getTaxSummary(year)
      .then((res) => {
        if (active) setSummary(res);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [year]);

  if (loading && !summary) {
    return (
      <View style={[styles.card2, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
        <ActivityIndicator size="small" color={colors.ink} />
      </View>
    );
  }

  const total = summary?.total_deductible ?? 0;
  const missing = summary?.missing_receipts ?? 0;
  const items = summary?.items ?? [];

  const handleExportZip = async () => {
    const url = api.finance.getTaxExportUrl(year);
    await copyToClipboard(url);
    setExportMsg('Link do pacote ZIP + CSV copiado.');
    await Share.share({
      message: `IRPF ${year} · Dedutíveis: ${formatBRL(total)} (${items.length} lançamentos, ${missing} sem recibo).\nPacote ZIP: ${url}`,
    }).catch(() => {});
  };

  return (
    <View>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
        {[year - 1, year].map((y) => {
          const active = y === year;
          return (
            <TouchableOpacity
              key={y}
              style={{
                paddingHorizontal: 14,
                paddingVertical: 7,
                borderRadius: 999,
                backgroundColor: active ? colors.ink : colors.surf,
                borderWidth: 1,
                borderColor: colors.hairline,
              }}
              onPress={() => setYear(y)}
            >
              <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 12.5, fontWeight: '600', color: active ? colors.bg : colors.ink }}>
                IRPF {y}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <StaggerItem index={0} style={[styles.card2, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
        <Text style={[styles.eyebrow, { color: colors.muted }]}>DEDUTÍVEIS EM {year}</Text>
        <CountUpText
          value={total}
          decimals={2}
          prefix="R$ "
          privacyHidden={isPrivacyHidden}
          maskedText="R$ •••••"
          style={[styles.bigValue, tabularNumbers, { color: colors.ink }]}
        />
        <Text style={[styles.rowMeta, { color: missing > 0 ? colors.orange : colors.acc, marginTop: 8 }]}>
          {missing > 0 ? `Faltam ${missing} recibo(s) anexado(s)` : 'Todos os lançamentos têm recibo'}
        </Text>
      </StaggerItem>

      {items.length === 0 ? (
        <View style={[styles.card2, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
          <Text style={[styles.emptyText, { color: colors.muted }]}>
            Nenhum gasto dedutível (Saúde/Educação/PGBL) identificado em {year}. Marque manualmente no detalhe da transação.
          </Text>
        </View>
      ) : (
        <View style={[styles.card2Flush, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
          {items.map((it, idx) => (
            <View key={it.transaction_id} style={[styles.txRow, idx > 0 && { borderTopWidth: 1, borderTopColor: colors.line }]}>
              <View style={styles.rowBody}>
                <Text style={[styles.rowTitle, { color: colors.ink }]} numberOfLines={1}>{it.description}</Text>
                <Text style={[styles.rowMeta, { color: it.has_receipt ? colors.acc : colors.orange }]}>
                  {it.occurred_at} · {it.tax_category} · {it.has_receipt ? 'Com recibo' : 'Falta recibo'}
                </Text>
              </View>
              <Text style={[styles.rowAmount, tabularNumbers, { color: colors.ink }]}>
                {maskBRL(isPrivacyHidden, formatBRL(it.amount))}
              </Text>
            </View>
          ))}
        </View>
      )}

      <TouchableOpacity
        style={[styles.primaryPillBtn, { backgroundColor: colors.ink, marginTop: 18 }]}
        onPress={() => onAskVito(`Prepare um resumo dos meus gastos dedutíveis do IRPF ${year} (${formatBRL(total)}) e me lembre dos ${missing} recibos pendentes.`)}
      >
        <Text style={[styles.primaryPillBtnText, { color: colors.bg }]}>Revisar IRPF {year} com o Vito</Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={{ height: 42, borderRadius: 21, borderWidth: 1.5, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center', marginTop: 10 }}
        onPress={() => void handleExportZip()}
      >
        <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600', color: colors.ink }}>Exportar ZIP + CSV ({year})</Text>
      </TouchableOpacity>
      {!!exportMsg && (
        <Text style={[styles.rowMeta, { color: colors.muted, marginTop: 8, textAlign: 'center' }]}>{exportMsg}</Text>
      )}
    </View>
  );
};
