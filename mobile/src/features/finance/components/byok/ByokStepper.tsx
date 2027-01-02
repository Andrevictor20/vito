import React from 'react';
import { Keyboard, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { useTheme } from '../../../../context/ThemeContext';
import { tabularNumbers } from '../../../../theme/tokens';
import type { useByokSetup } from '../../hooks/useByokSetup';
import { canValidate, isPluggyUuid, maskClientIdShort } from '../../utils/pluggyKeys';
import { KeyPasteField } from './KeyPasteField';
import { ActionButton, ErrorText, StatusBanner } from './byokUi';

type Setup = ReturnType<typeof useByokSetup>;

/** Stepper enxuto em 2 passos exclusivos via Pluggy Passport (Client ID + Secret → Item IDs). */
export const ByokStepper: React.FC<{ setup: Setup }> = ({ setup: s }) => {
  const { colors } = useTheme();
  const stepNum = s.step === '1' ? 1 : 2;
  const fieldInvalid = s.authStatus === 'error' || s.authStatus === 'offline';

  const chipLabel =
    s.clipboardUuids.length > 1
      ? 'Colar Client ID e Secret copiados'
      : s.clipboardUuids.length === 1
        ? `Colar código copiado (${maskClientIdShort(s.clipboardUuids[0])})`
        : '';

  const step2Candidate =
    s.clipboardUuids.find(
      (u) =>
        isPluggyUuid(u) &&
        u.toLowerCase() !== s.clientId.toLowerCase() &&
        u.toLowerCase() !== s.clientSecret.toLowerCase(),
    ) || '';

  const hasValidItemId = s.itemIds.some((v) => isPluggyUuid(v));

  return (
    <View style={{ gap: 16 }}>
      <View style={styles.headerBlock}>
        <Text style={[styles.heading, { color: colors.ink }]}>Conectar via Pluggy Passport</Text>
        <View style={styles.progRow}>
          <View style={styles.segTrackRow}>
            {[1, 2].map((n) => (
              <View
                key={n}
                style={[styles.segBar, { backgroundColor: n <= stepNum ? colors.ink : colors.line }]}
              />
            ))}
          </View>
          <Text style={[styles.stepCounter, tabularNumbers, { color: colors.muted }]}>
            {`${stepNum} de 2`}
          </Text>
        </View>
      </View>

      {/* PASSO 1: Client ID + Client Secret do Pluggy Passport */}
      {stepNum === 1 && (
        <View style={[styles.guideBox, { backgroundColor: colors.surfaceContainerLow, borderColor: colors.line }]}>
          <Text style={[styles.guideBoxHeading, { color: colors.ink }]}>
            1. Credenciais do Pluggy Passport
          </Text>
          <Text style={[styles.vp, { color: colors.muted }]}>
            Conecte seus bancos no Pluggy Passport, entre em Acesso à API e copie o Client ID e o Client Secret.
          </Text>
          <ActionButton
            icon="open-in-new"
            label="Abrir Pluggy Passport"
            disabled={s.busy}
            onPress={() => void s.openPassportExternal()}
          />
          {!!chipLabel && !s.busy && (
            <TouchableOpacity
              style={[styles.cchip, { borderColor: colors.acc, backgroundColor: colors.greenBg }]}
              onPress={() => s.applySuggestion()}
            >
              <ProtoUiIcon name="content-copy" size={16} color={colors.acc} />
              <Text style={[styles.cchipText, { color: colors.ink }]} numberOfLines={1}>
                {chipLabel}
              </Text>
            </TouchableOpacity>
          )}
          <KeyPasteField
            label="Client ID"
            value={s.clientId}
            onChangeText={(v) => s.updateField('id', v)}
            onPaste={() => void s.paste('id')}
            locked={s.busy}
            invalid={fieldInvalid}
          />
          <KeyPasteField
            label="Client Secret"
            secret
            value={s.clientSecret}
            onChangeText={(v) => s.updateField('secret', v)}
            onPaste={() => void s.paste('secret')}
            locked={s.busy}
            invalid={fieldInvalid}
          />
          {s.authStatus === 'validating' && (
            <StatusBanner kind="loading" title="Validando no Pluggy..." subtitle="Aguarde um instante." />
          )}
          {s.authStatus === 'validated' && (
            <StatusBanner
              kind="ok"
              title="Credenciais validadas!"
              subtitle={s.validationNote || 'Agora informe os Item IDs dos seus bancos.'}
            />
          )}
          {(s.authStatus === 'error' || s.authStatus === 'offline') && (
            <StatusBanner
              kind="bad"
              title={s.authStatus === 'offline' ? 'Sem internet' : 'Não foi possível validar'}
              subtitle={s.error}
            />
          )}
          <ActionButton
            primary
            label={s.validated ? 'Continuar para os bancos' : 'Validar credenciais'}
            busy={s.busy}
            disabled={!canValidate(s.clientId, s.clientSecret)}
            style={{ marginTop: 14 }}
            onPress={() => {
              Keyboard.dismiss();
              if (s.validated) s.goTo('2');
              else void s.validateKeys();
            }}
          />
        </View>
      )}

      {/* PASSO 2: Item IDs dos bancos no Pluggy Passport */}
      {stepNum === 2 && (
        <View style={[styles.guideBox, { backgroundColor: colors.surfaceContainerLow, borderColor: colors.line }]}>
          <Pressable onPress={() => s.goTo('1')} hitSlop={8} style={{ marginBottom: 8 }}>
            <Text style={[styles.backStepText, { color: colors.muted }]}>← Editar Client ID e Secret</Text>
          </Pressable>
          <Text style={[styles.guideBoxHeading, { color: colors.ink }]}>
            2. Cole o Item ID de cada banco
          </Text>
          <Text style={[styles.vp, { color: colors.muted }]}>
            No Pluggy Passport (Acesso à API → Conexões disponíveis), copie o Item ID de cada banco que deseja trazer para o Vito.
          </Text>
          <ActionButton
            icon="open-in-new"
            label="Abrir Pluggy Passport"
            disabled={s.busy}
            onPress={() => void s.openPassportExternal()}
          />
          {!!step2Candidate && (
            <TouchableOpacity
              style={[styles.cchip, { borderColor: colors.acc, backgroundColor: colors.greenBg }]}
              onPress={() => {
                const emptyIdx = s.itemIds.findIndex((v) => !v.trim());
                if (emptyIdx >= 0) s.updateItemIdAt(emptyIdx, step2Candidate);
                else {
                  s.addItemIdField();
                  s.updateItemIdAt(s.itemIds.length, step2Candidate);
                }
              }}
            >
              <ProtoUiIcon name="content-copy" size={16} color={colors.acc} />
              <Text style={[styles.cchipText, { color: colors.ink }]} numberOfLines={1}>
                {`Colar Item ID copiado (${maskClientIdShort(step2Candidate)})`}
              </Text>
            </TouchableOpacity>
          )}

          {s.itemIds.map((val, idx) => (
            <KeyPasteField
              key={`passport-item-${idx}`}
              label={s.itemIds.length === 1 ? 'Item ID do banco' : `Banco ${idx + 1} · Item ID`}
              placeholder="Cole ou digite o Item ID (UUID)"
              value={val}
              onChangeText={(v) => s.updateItemIdAt(idx, v)}
              onPaste={() => void s.pasteItemIdAt(idx)}
              locked={s.busy}
              onRemove={s.itemIds.length > 1 ? () => s.removeItemIdField(idx) : undefined}
            />
          ))}

          <Pressable
            onPress={s.addItemIdField}
            disabled={s.busy}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.addMoreBtn,
              { borderColor: colors.line, opacity: pressed ? 0.72 : 1 },
            ]}
          >
            <ProtoUiIcon name="add" size={17} color={colors.ink} />
            <Text style={[styles.addMoreText, { color: colors.ink }]}>Adicionar outro banco (Item ID)</Text>
          </Pressable>

          {s.error ? <ErrorText message={s.error} /> : null}

          <ActionButton
            primary
            icon="sync"
            label="Conectar e sincronizar bancos"
            busy={s.busy}
            disabled={!hasValidItemId}
            style={{ marginTop: 14 }}
            onPress={() => {
              Keyboard.dismiss();
              void s.completeConnectSync();
            }}
          />
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  headerBlock: { gap: 12, marginTop: 6 },
  heading: {
    fontSize: 26,
    lineHeight: 32,
    fontFamily: 'Inter_500Medium',
    letterSpacing: -0.5,
  },
  progRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  segTrackRow: { flex: 1, flexDirection: 'row', gap: 6 },
  segBar: { flex: 1, height: 4, borderRadius: 999 },
  stepCounter: { fontFamily: 'Inter_600SemiBold', fontSize: 12 },
  vp: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20, marginBottom: 12 },
  guideBox: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 24,
    padding: 18,
  },
  guideBoxHeading: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 18,
    lineHeight: 24,
    letterSpacing: -0.2,
    marginBottom: 8,
  },
  backStepText: { fontFamily: 'Inter_600SemiBold', fontSize: 13.5, fontWeight: '600' },
  cchip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 19,
    borderWidth: 1.5,
    borderStyle: 'dashed',
  },
  cchipText: { flex: 1, fontFamily: 'Inter_600SemiBold', fontSize: 13, fontWeight: '600' },
  addMoreBtn: {
    marginTop: 12,
    minHeight: 42,
    borderRadius: 21,
    borderWidth: 1,
    borderStyle: 'dashed',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  addMoreText: { fontFamily: 'Inter_600SemiBold', fontSize: 13.5, fontWeight: '600' },
});
