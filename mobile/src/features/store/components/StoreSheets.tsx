import React, { useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { VitoSheet } from '../../../components/ui/VitoSheet';
import { LEGAL_DOCS } from '../data/storeCatalogData';
import type { ExportFilterPayload, ExportPeriod } from '../services/storeComplianceApi';

const EXPORT_PERIOD_OPTIONS: { key: ExportPeriod; label: string }[] = [
  { key: '30d', label: '30 dias' },
  { key: '90d', label: '90 dias' },
  { key: '1y', label: '1 ano' },
  { key: 'custom', label: 'Personalizado' },
  { key: 'all', label: 'Desde o começo' },
];

export type StoreActiveSheet =
  | null
  | 'terms'
  | 'priv'
  | 'oss'
  | 'contact'
  | 'report'
  | 'rate'
  | 'export'
  | 'delete';

interface StoreSheetsProps {
  activeSheet: StoreActiveSheet;
  onClose: () => void;
  exportDone: boolean;
  onExportPdf: (filter: ExportFilterPayload) => Promise<void>;
  onExportJson: (filter: ExportFilterPayload) => Promise<void>;
  onSendSupport: (msg: string) => Promise<void>;
  onReportAi: (reason: string) => Promise<void>;
  onRateApp: (stars: number) => void;
  onConfirmDelete: (confirmation: string) => Promise<void>;
}

export const StoreSheets: React.FC<StoreSheetsProps> = ({
  activeSheet,
  onClose,
  exportDone,
  onExportPdf,
  onExportJson,
  onSendSupport,
  onReportAi,
  onRateApp,
  onConfirmDelete,
}) => {
  const { colors } = useTheme();
  const [supportMsg, setSupportMsg] = useState('');
  const [stars, setStars] = useState(0);
  const [delText, setDelText] = useState('');
  const [busy, setBusy] = useState(false);
  const [exportPeriod, setExportPeriod] = useState<ExportPeriod>('90d');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  if (activeSheet === 'terms' || activeSheet === 'priv' || activeSheet === 'oss') {
    const doc = LEGAL_DOCS[activeSheet];
    return (
      <VitoSheet visible title={doc.title} subtitle={doc.subtitle} onClose={onClose}>
        <ScrollView contentContainerStyle={styles.body}>
          {doc.sections.map((s) => (
            <View key={s.heading} style={styles.docSec}>
              <Text style={[styles.docH, { color: colors.ink }]}>{s.heading}</Text>
              <Text style={[styles.docP, { color: colors.muted }]}>{s.body}</Text>
            </View>
          ))}
          <TouchableOpacity style={[styles.secBtn, { backgroundColor: colors.surf }]} onPress={onClose}>
            <Text style={[styles.secBtnText, { color: colors.ink }]}>Fechar</Text>
          </TouchableOpacity>
        </ScrollView>
      </VitoSheet>
    );
  }

  if (activeSheet === 'contact') {
    return (
      <VitoSheet visible title="Falar com o suporte" subtitle="Descreva o que aconteceu" onClose={onClose}>
        <View style={styles.body}>
          <TextInput
            style={[styles.textarea, { backgroundColor: colors.surf, borderColor: colors.line, color: colors.ink }]}
            value={supportMsg}
            onChangeText={setSupportMsg}
            multiline
            placeholder="Como podemos ajudar?"
            placeholderTextColor={colors.muted}
          />
          <TouchableOpacity
            style={[styles.priBtn, { backgroundColor: colors.ink, opacity: !supportMsg.trim() || busy ? 0.5 : 1 }]}
            disabled={!supportMsg.trim() || busy}
            onPress={async () => {
              setBusy(true);
              try {
                await onSendSupport(supportMsg.trim());
                setSupportMsg('');
              } finally {
                setBusy(false);
              }
            }}
          >
            <Text style={[styles.priBtnText, { color: colors.bg }]}>Enviar mensagem</Text>
          </TouchableOpacity>
        </View>
      </VitoSheet>
    );
  }

  if (activeSheet === 'report') {
    const reasons = [
      'Informação incorreta',
      'Conteúdo ofensivo ou perigoso',
      'Vazamento de dados pessoais',
      'Outro motivo',
    ];
    return (
      <VitoSheet visible title="Denunciar resposta" subtitle="Ajude a tornar o Vito mais seguro" onClose={onClose}>
        <View style={styles.body}>
          <View style={[styles.lst, { backgroundColor: colors.surf, borderColor: colors.line }]}>
            {reasons.map((r, idx) => (
              <TouchableOpacity
                key={r}
                style={[styles.row, idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line }]}
                onPress={() => onReportAi(r)}
              >
                <Text style={[styles.rowTitle, { color: colors.ink }]}>{r}</Text>
                <ProtoUiIcon name="chevron-right" size={20} color={colors.muted} />
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </VitoSheet>
    );
  }

  if (activeSheet === 'rate') {
    return (
      <VitoSheet visible title="Gostando do Vito?" subtitle="Sua avaliação ajuda muito" onClose={onClose}>
        <View style={styles.body}>
          <View style={styles.starsRow}>
            {[1, 2, 3, 4, 5].map((n) => (
              <TouchableOpacity key={n} onPress={() => setStars(n)} style={styles.starBtn}>
                <ProtoUiIcon
                  name={n <= stars ? 'star' : 'star-border'}
                  size={34}
                  color={n <= stars ? colors.fin : colors.muted}
                />
              </TouchableOpacity>
            ))}
          </View>
          <TouchableOpacity
            style={[styles.priBtn, { backgroundColor: colors.ink, opacity: stars === 0 ? 0.4 : 1 }]}
            disabled={stars === 0}
            onPress={() => {
              const s = stars;
              setStars(0);
              onRateApp(s);
            }}
          >
            <Text style={[styles.priBtnText, { color: colors.bg }]}>
              {stars === 0 ? 'Selecione uma nota' : stars >= 4 ? 'Avaliar na loja' : 'Enviar feedback'}
            </Text>
          </TouchableOpacity>
        </View>
      </VitoSheet>
    );
  }

  if (activeSheet === 'export') {
    const customInvalid =
      exportPeriod === 'custom' &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(customFrom.trim()) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(customTo.trim()) ||
        customFrom.trim() > customTo.trim());
    const buildFilter = (): ExportFilterPayload =>
      exportPeriod === 'custom'
        ? { period: 'custom', from: customFrom.trim(), to: customTo.trim() }
        : { period: exportPeriod };

    return (
      <VitoSheet
        visible
        title="Baixar meus dados"
        subtitle="Escolha o período e o formato (LGPD)"
        onClose={onClose}
      >
        <View style={styles.body}>
          <Text style={[styles.docH, { color: colors.ink, marginTop: 0 }]}>Período do histórico</Text>
          <View style={styles.chipsWrap}>
            {EXPORT_PERIOD_OPTIONS.map((opt) => {
              const active = exportPeriod === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? colors.ink : colors.surf,
                      borderColor: active ? colors.ink : colors.line,
                    },
                  ]}
                  onPress={() => setExportPeriod(opt.key)}
                  disabled={busy}
                >
                  <Text style={[styles.chipText, { color: active ? colors.bg : colors.ink }]}>
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {exportPeriod === 'custom' && (
            <View style={styles.dateRow}>
              <TextInput
                style={[styles.input, styles.dateInput, { backgroundColor: colors.surf, borderColor: colors.line, color: colors.ink }]}
                value={customFrom}
                onChangeText={setCustomFrom}
                placeholder="De (AAAA-MM-DD)"
                placeholderTextColor={colors.muted}
                autoCapitalize="none"
              />
              <TextInput
                style={[styles.input, styles.dateInput, { backgroundColor: colors.surf, borderColor: colors.line, color: colors.ink }]}
                value={customTo}
                onChangeText={setCustomTo}
                placeholder="Até (AAAA-MM-DD)"
                placeholderTextColor={colors.muted}
                autoCapitalize="none"
              />
            </View>
          )}

          {exportPeriod === 'all' && (
            <View style={[styles.warnBox, { backgroundColor: colors.surf }]}>
              <Text style={[styles.docP, { color: colors.muted, fontFamily: 'Inter_400Regular', fontSize: 12.5 }]}>
                Pode gerar um arquivo maior e levar alguns segundos a mais.
              </Text>
            </View>
          )}

          <Text style={[styles.docP, { color: colors.muted, fontFamily: 'Inter_400Regular', fontSize: 12.5 }]}>
            Dados atuais da conta (perfil, privacidade, contas e metas) sempre são incluídos. Credenciais e segredos são omitidos.
          </Text>

          {busy ? (
            <View style={{ alignItems: 'center', paddingVertical: 14 }}>
              <ActivityIndicator size="large" color={colors.acc} />
              <Text style={[styles.docP, { color: colors.muted, marginTop: 10 }]}>
                Preparando sua cópia…
              </Text>
            </View>
          ) : (
            <>
              <TouchableOpacity
                style={[styles.priBtn, { backgroundColor: colors.ink, opacity: customInvalid ? 0.4 : 1 }]}
                disabled={customInvalid}
                onPress={async () => {
                  setBusy(true);
                  try {
                    await onExportPdf(buildFilter());
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <Text style={[styles.priBtnText, { color: colors.bg }]}>
                  {exportDone ? 'Baixar novo PDF' : 'Baixar PDF (recomendado)'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.secBtn, { backgroundColor: colors.surf, opacity: customInvalid ? 0.4 : 1 }]}
                disabled={customInvalid}
                onPress={async () => {
                  setBusy(true);
                  try {
                    await onExportJson(buildFilter());
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <Text style={[styles.secBtnText, { color: colors.ink }]}>
                  Exportar JSON (portabilidade)
                </Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </VitoSheet>
    );
  }

  if (activeSheet === 'delete') {
    const canDelete = delText.trim().toUpperCase() === 'EXCLUIR';
    return (
      <VitoSheet
        visible
        title="Excluir conta?"
        subtitle="Esta ação é permanente após 30 dias"
        onClose={onClose}
      >
        <View style={styles.body}>
          <View style={[styles.warnBox, { backgroundColor: colors.redBg }]}>
            <Text style={[styles.docP, { color: colors.ink }]}>
              Serão removidos: conversas, agenda, tarefas, finanças, bots, memória e integrações. Assinaturas na loja devem ser canceladas nos ajustes da loja.
            </Text>
          </View>
          <TextInput
            style={[styles.input, { backgroundColor: colors.surf, borderColor: colors.line, color: colors.ink }]}
            value={delText}
            onChangeText={setDelText}
            placeholder="Digite EXCLUIR para confirmar"
            placeholderTextColor={colors.muted}
            autoCapitalize="characters"
          />
          <TouchableOpacity
            style={[styles.delBtn, { backgroundColor: colors.red, opacity: canDelete && !busy ? 1 : 0.4 }]}
            disabled={!canDelete || busy}
            onPress={async () => {
              setBusy(true);
              try {
                await onConfirmDelete(delText.trim().toUpperCase());
                setDelText('');
              } finally {
                setBusy(false);
              }
            }}
          >
            <Text style={styles.delBtnText}>Excluir minha conta</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.secBtn, { backgroundColor: colors.surf }]} onPress={onClose}>
            <Text style={[styles.secBtnText, { color: colors.ink }]}>Cancelar</Text>
          </TouchableOpacity>
        </View>
      </VitoSheet>
    );
  }

  return null;
};

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingBottom: 28, gap: 12 },
  docSec: { gap: 4 },
  docH: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600', marginTop: 4 },
  docP: { fontFamily: 'Inter_400Regular', fontSize: 13.5, lineHeight: 20 },
  textarea: {
    height: 110,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    fontFamily: 'Inter_400Regular', fontSize: 14,
    textAlignVertical: 'top',
  },
  input: { height: 46, borderRadius: 14, borderWidth: 1, paddingHorizontal: 14, fontFamily: 'Inter_400Regular', fontSize: 14.5 },
  priBtn: { height: 48, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  priBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 14.5, fontWeight: '600' },
  secBtn: { height: 46, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  secBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600' },
  delBtn: { height: 48, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  delBtnText: { color: '#fff', fontFamily: 'Inter_600SemiBold', fontSize: 14.5, fontWeight: '600' },
  warnBox: { borderRadius: 16, padding: 12 },
  lst: { borderRadius: 18, borderWidth: 1, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 14 },
  rowTitle: { fontFamily: 'Inter_500Medium', fontSize: 14.5, fontWeight: '500' },
  starsRow: { flexDirection: 'row', justifyContent: 'center', gap: 10, paddingVertical: 8 },
  starBtn: { padding: 4 },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1 },
  chipText: { fontFamily: 'Inter_600SemiBold', fontSize: 12.5, fontWeight: '600' },
  dateRow: { flexDirection: 'row', gap: 8 },
  dateInput: { flex: 1 },
});
