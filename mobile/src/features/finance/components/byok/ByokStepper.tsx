import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { VitoGlassSurface } from '../../../../components/glass';
import { useTheme } from '../../../../context/ThemeContext';
import { tokens } from '../../../../theme/tokens';
import type { useByokSetup } from '../../hooks/useByokSetup';
import { isStepUnlocked } from '../../utils/byokFlow';
import { canValidate, isPluggyUuid, maskClientIdShort } from '../../utils/pluggyKeys';
import { KeyPasteField } from './KeyPasteField';
import { ActionButton, ErrorText, StatusBanner, VerticalStep } from './byokUi';

type Setup = ReturnType<typeof useByokSetup>;

const stateOf = (n: '1' | '2' | '3', s: Setup): 'locked' | 'active' | 'done' => {
  const order = { '1': 1, '2': 2, '3': 3, tutorial: 0, done: 4 } as const;
  if (order[s.step] > order[n]) return 'done';
  if (order[s.step] === order[n] && isStepUnlocked(n, s.step, s.validated)) return 'active';
  return 'locked';
};

/** Card de passo didático numerado para o onboarding manual e no navegador externo. */
const GuideStepRow: React.FC<{
  num: number;
  title: string;
  desc: string;
  isLast?: boolean;
}> = ({ num, title, desc, isLast }) => {
  const { colors } = useTheme();
  return (
    <View style={[styles.guideRow, isLast && { marginBottom: 0 }]}>
      <View style={[styles.guideNumBadge, { backgroundColor: colors.surf, borderColor: colors.line }]}>
        <Text style={[styles.guideNumText, { color: colors.ink }]}>{num}</Text>
      </View>
      <View style={styles.guideTextCol}>
        <Text style={[styles.guideTitle, { color: colors.ink }]}>{title}</Text>
        <Text style={[styles.guideDesc, { color: colors.muted }]}>{desc}</Text>
      </View>
    </View>
  );
};

/** Stepper vertical didático e visual para o fluxo BYOK com navegador externo. */
export const ByokStepper: React.FC<{ setup: Setup }> = ({ setup: s }) => {
  const { colors } = useTheme();
  const [showManualCode, setShowManualCode] = React.useState(false);
  const s1State = stateOf('1', s);
  const s2State = stateOf('2', s);
  const s3State = stateOf('3', s);
  const activeStepNum = s.step === '3' ? 3 : s.step === '2' ? 2 : 1;
  const lockedStep1 = s.authStatus === 'validating' || s.validated;
  const fieldInvalid = s.authStatus === 'error' || s.authStatus === 'offline';

  const chipLabel =
    s.clipboardUuids.length > 1
      ? 'Colar os dois códigos copiados'
      : s.clipboardUuids.length === 1
        ? `Colar ${s.clientId || !isPluggyUuid(s.clipboardUuids[0]) ? 'segundo código' : 'primeiro código'} copiado (${maskClientIdShort(s.clipboardUuids[0])})`
        : '';

  const step2Candidate =
    s.clipboardUuids.find(
      (u) =>
        isPluggyUuid(u) &&
        u.toLowerCase() !== s.clientId.toLowerCase() &&
        u.toLowerCase() !== s.clientSecret.toLowerCase(),
    ) || '';
  const step2ChipLabel = step2Candidate
    ? `Colar código copiado (${maskClientIdShort(step2Candidate)})`
    : '';

  return (
    <View>
      <Text style={[styles.heading, { color: colors.ink }]}>Conecte seus bancos</Text>
      <Text style={[styles.sub, { color: colors.muted }]}>
        Etapa {activeStepNum} de 3 · Rápido, seguro e apenas leitura.
      </Text>

      <View style={{ flexDirection: 'row', gap: 6, marginBottom: 18 }}>
        {[1, 2, 3].map((n) => (
          <View
            key={n}
            style={{
              flex: 1,
              height: 5,
              borderRadius: 3,
              backgroundColor: n <= activeStepNum ? colors.ink : colors.line,
            }}
          />
        ))}
      </View>

      {/* ETAPA 1: Liberar acesso seguro */}
      <VerticalStep
        index={1}
        title="Liberar acesso seguro"
        state={s1State}
        showDoneBody={s.authStatus === 'validated'}
      >
        <VitoGlassSurface variant="card" borderRadius={20} style={styles.guideBox}>
          <Text style={[styles.guideBoxHeading, { color: colors.ink }]}>Em menos de 1 minuto:</Text>
          <GuideStepRow
            num={1}
            title="Entre na sua conta parceira"
            desc="Toque abaixo para abrir no navegador e entrar com seu e-mail."
          />
          <GuideStepRow
            num={2}
            title="Copie os dois códigos"
            desc="Abra a área de aplicações e copie o primeiro e o segundo código."
          />
          <GuideStepRow
            num={3}
            title="Cole aqui e confirme"
            desc="Volte para o Vito, toque em Colar em cada campo e avance."
            isLast
          />
        </VitoGlassSurface>

        <ActionButton
          primary
          icon="open-in-new"
          label="Abrir painel de acesso"
          disabled={s.authStatus === 'validating'}
          onPress={s.openDashboardExternal}
        />

        {!!chipLabel && !lockedStep1 && (
          <TouchableOpacity
            style={[styles.cchip, { borderColor: colors.acc, backgroundColor: colors.greenBg }]}
            onPress={() => s.applySuggestion()}
            accessibilityRole="button"
            accessibilityLabel={chipLabel}
          >
            <ProtoUiIcon name="content-copy" size={16} color={colors.acc} />
            <Text style={[styles.cchipText, { color: colors.ink }]} numberOfLines={1}>
              {chipLabel}
            </Text>
          </TouchableOpacity>
        )}

        <KeyPasteField
          label="Primeiro código de acesso"
          value={s.clientId}
          onChangeText={(v) => s.updateField('id', v)}
          onPaste={() => s.paste('id')}
          locked={lockedStep1}
          invalid={fieldInvalid}
        />
        <KeyPasteField
          label="Segundo código (chave secreta)"
          secret
          value={s.clientSecret}
          onChangeText={(v) => s.updateField('secret', v)}
          onPaste={() => s.paste('secret')}
          locked={lockedStep1}
          invalid={fieldInvalid}
        />

        {s.authStatus === 'validating' && (
          <StatusBanner
            kind="loading"
            title="Conferindo seus códigos..."
            subtitle="Aguarde um instante."
          />
        )}
        {s.authStatus === 'validated' && (
          <StatusBanner
            kind="ok"
            title="Tudo certo!"
            subtitle="Acesso confirmado e protegido no seu aparelho."
          />
        )}
        {(s.authStatus === 'error' || s.authStatus === 'offline') && (
          <StatusBanner
            kind="bad"
            title={s.authStatus === 'offline' ? 'Sem internet' : 'Códigos não confirmados'}
            subtitle={s.error}
          />
        )}

        {!s.validated && s.authStatus !== 'validating' && (
          <ActionButton
            label="Confirmar códigos"
            busy={s.busy}
            disabled={!canValidate(s.clientId, s.clientSecret)}
            onPress={() => void s.validateKeys()}
          />
        )}
      </VerticalStep>

      {/* ETAPA 2: Escolher seu banco */}
      <VerticalStep index={2} title="Escolher seu banco" state={s2State}>
        <Text style={[styles.vp, { color: colors.muted, marginBottom: 12 }]}>
          Escolha o banco que quer acompanhar. A confirmação acontece direto no aplicativo do seu banco.
        </Text>

        <ActionButton
          primary
          icon="account-balance"
          label="Escolher meu banco"
          busy={s.busy}
          onPress={() => void s.openConnectWidget()}
        />

        <ActionButton
          icon="open-in-new"
          label="Abrir no navegador"
          busy={s.busy}
          style={{ marginTop: 8 }}
          onPress={s.openConnectExternal}
        />

        {!!step2ChipLabel && (
          <TouchableOpacity
            style={[styles.cchip, { borderColor: colors.acc, backgroundColor: colors.greenBg }]}
            onPress={() => s.updateConnectionItemId(step2Candidate)}
            accessibilityRole="button"
            accessibilityLabel={step2ChipLabel}
          >
            <ProtoUiIcon name="content-copy" size={16} color={colors.acc} />
            <Text style={[styles.cchipText, { color: colors.ink }]} numberOfLines={1}>
              {step2ChipLabel}
            </Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          onPress={() => setShowManualCode((p) => !p)}
          style={{ marginTop: 12, marginBottom: 4 }}
        >
          <Text style={{ fontSize: 12, fontWeight: '600', color: colors.muted, textAlign: 'center' }}>
            {showManualCode ? 'Ocultar código manual' : 'Precisa colar um código manualmente?'}
          </Text>
        </TouchableOpacity>

        {showManualCode && (
          <KeyPasteField
            label="Código da conexão (opcional)"
            value={s.connectionItemId}
            onChangeText={(v) => s.updateConnectionItemId(v)}
            onPaste={s.pasteConnectionItemId}
          />
        )}

        <ActionButton
          icon="sync"
          label="Já autorizei · Atualizar contas"
          busy={s.busy}
          style={{ marginTop: 10 }}
          onPress={() => void s.completeConnectSync(s.connectionItemId)}
        />

        {s.error ? <ErrorText message={s.error} /> : null}
      </VerticalStep>

      {/* ETAPA 3: Importar saldos e lançamentos */}
      <VerticalStep index={3} title="Importar saldos e lançamentos" state={s3State} isLast>
        <Text style={[styles.vp, { color: colors.muted }]}>
          O Vito lê suas contas em modo apenas leitura e nunca guarda a senha do seu banco.
        </Text>
        {s.step === '3' && <ErrorText message={s.error} />}
        <ActionButton primary icon="sync" label="Importar minhas contas" busy={s.busy} onPress={() => void s.completeConnectSync('')} />
      </VerticalStep>

      <TouchableOpacity onPress={s.showTutorial} style={styles.tutorialLink} accessibilityRole="button">
        <Text style={[styles.tutorialLinkText, { color: colors.muted }]}>Ver tutorial</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  heading: {
    fontSize: 28,
    lineHeight: 33,
    fontFamily: tokens.typography.family.montserratBold,
    letterSpacing: -0.6,
    marginTop: 18,
  },
  sub: { fontSize: 15, lineHeight: 22, marginTop: 8, marginBottom: 20 },
  vp: { fontSize: 14, lineHeight: 21, marginBottom: 8 },
  guideBox: {
    padding: 14,
    marginBottom: 12,
  },
  guideBoxHeading: {
    fontSize: 13.5,
    fontWeight: '700',
    marginBottom: 12,
  },
  guideRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 12,
  },
  guideNumBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  guideNumText: {
    fontSize: 12,
    fontWeight: '700',
  },
  guideTextCol: {
    flex: 1,
  },
  guideTitle: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 2,
  },
  guideDesc: {
    fontSize: 12.5,
    lineHeight: 18,
  },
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
  cchipText: { flex: 1, fontSize: 13, fontWeight: '600' },
  tutorialLink: { height: 40, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  tutorialLinkText: { fontSize: 14, fontWeight: '600' },
});
