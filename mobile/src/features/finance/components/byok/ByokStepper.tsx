import React from 'react';
import { Keyboard, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { useTheme } from '../../../../context/ThemeContext';
import { tokens } from '../../../../theme/tokens';
import type { useByokSetup } from '../../hooks/useByokSetup';
import { isStepUnlocked } from '../../utils/byokFlow';
import { canValidate, isPluggyUuid, maskClientIdShort } from '../../utils/pluggyKeys';
import { KeyPasteField } from './KeyPasteField';
import { ActionButton, ErrorText, StatusBanner, VerticalStep } from './byokUi';
import { FinanceWebhookCard } from '../subscreens/FinanceWebhookCard';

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
      <View style={[styles.guideNumBadge, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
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
  const [authSubStep, setAuthSubStep] = React.useState<1 | 2>(1);
  const [showWebhookStep, setShowWebhookStep] = React.useState(false);
  const stepNum = showWebhookStep ? 5 : s.step === '3' ? 4 : s.step === '2' ? 3 : authSubStep;
  const lockedStep1 = s.authStatus === 'validating' || s.validated;
  const fieldInvalid = s.authStatus === 'error' || s.authStatus === 'offline';

  const chipLabel =
    s.clipboardUuids.length > 1
      ? 'Colar os dois códigos copiados'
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
  const step2ChipLabel = step2Candidate
    ? `Colar código copiado (${maskClientIdShort(step2Candidate)})`
    : '';

  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={[styles.heading, { color: colors.ink, marginBottom: 0 }]}>Conectar banco</Text>
        <Text style={{ fontSize: 12, fontWeight: '700', color: colors.muted }}>{stepNum} de 5</Text>
      </View>

      <View style={{ flexDirection: 'row', gap: 6 }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <View
            key={n}
            style={{
              flex: 1,
              height: 5,
              borderRadius: 3,
              backgroundColor: n <= stepNum ? colors.ink : colors.hairline,
            }}
          />
        ))}
      </View>

      {/* PASSO 1: Client ID */}
      {!showWebhookStep && s.step === '1' && authSubStep === 1 && (
        <View style={[styles.guideBox, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
          <Text style={[styles.guideBoxHeading, { color: colors.ink, fontSize: 18 }]}>
            1. Copie o Client ID
          </Text>
          <Text style={[styles.vp, { color: colors.muted, marginBottom: 12 }]}>
            Abra o Dashboard da Pluggy, entre em Aplicações no menu lateral e copie o campo Client ID.
          </Text>
          <ActionButton
            primary
            icon="open-in-new"
            label="Abrir Dashboard da Pluggy"
            disabled={s.authStatus === 'validating'}
            onPress={s.openDashboardExternal}
          />
          {!!chipLabel && !lockedStep1 && (
            <TouchableOpacity
              style={[styles.cchip, { borderColor: colors.acc, backgroundColor: colors.greenBg }]}
              onPress={() => s.applySuggestion()}
            >
              <ProtoUiIcon name="content-copy" size={16} color={colors.acc} />
              <Text style={[styles.cchipText, { color: colors.ink }]} numberOfLines={1}>{chipLabel}</Text>
            </TouchableOpacity>
          )}
          <KeyPasteField
            label="Client ID"
            value={s.clientId}
            onChangeText={(v) => s.updateField('id', v)}
            onPaste={() => s.paste('id')}
            locked={lockedStep1}
            invalid={fieldInvalid}
          />
          <ActionButton
            primary
            label="Próximo"
            onPress={() => {
              Keyboard.dismiss();
              setAuthSubStep(2);
            }}
          />
        </View>
      )}

      {/* PASSO 2: Client Secret */}
      {!showWebhookStep && s.step === '1' && authSubStep === 2 && (
        <View style={[styles.guideBox, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
          <TouchableOpacity onPress={() => setAuthSubStep(1)} style={{ marginBottom: 6 }}>
            <Text style={{ fontSize: 13, fontWeight: '600', color: colors.muted }}>← Voltar para Client ID</Text>
          </TouchableOpacity>
          <Text style={[styles.guideBoxHeading, { color: colors.ink, fontSize: 18 }]}>
            2. Copie o Client Secret
          </Text>
          <Text style={[styles.vp, { color: colors.muted, marginBottom: 10 }]}>
            Na mesma tela do Dashboard da Pluggy (Aplicações), copie o campo Client Secret. Se estiver oculto, toque em Gerar novo secret.
          </Text>
          <ActionButton
            icon="open-in-new"
            label="Abrir Dashboard da Pluggy"
            disabled={s.authStatus === 'validating'}
            onPress={s.openDashboardExternal}
          />
          <KeyPasteField
            label="Client Secret"
            secret
            value={s.clientSecret}
            onChangeText={(v) => s.updateField('secret', v)}
            onPaste={() => s.paste('secret')}
            locked={lockedStep1}
            invalid={fieldInvalid}
          />
          {s.authStatus === 'validating' && (
            <StatusBanner kind="loading" title="Validando na Pluggy..." subtitle="Aguarde um instante." />
          )}
          {s.authStatus === 'validated' && (
            <StatusBanner kind="ok" title="Chaves confirmadas!" subtitle="Pronto para escolher seu banco." />
          )}
          {(s.authStatus === 'error' || s.authStatus === 'offline') && (
            <StatusBanner
              kind="bad"
              title={s.authStatus === 'offline' ? 'Sem internet' : 'Não foi possível validar'}
              subtitle={s.error}
            />
          )}
          {!s.validated && s.authStatus !== 'validating' && (
            <ActionButton
              primary
              label="Validar e continuar"
              busy={s.busy}
              disabled={!canValidate(s.clientId, s.clientSecret)}
              onPress={() => {
                Keyboard.dismiss();
                void s.validateKeys();
              }}
            />
          )}
        </View>
      )}

      {/* PASSO 3: Escolher seu banco */}
      {!showWebhookStep && s.step === '2' && (
        <View style={[styles.guideBox, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
          <Text style={[styles.guideBoxHeading, { color: colors.ink, fontSize: 18 }]}>
            3. Escolha seu banco
          </Text>
          <Text style={[styles.vp, { color: colors.muted, marginBottom: 14 }]}>
            A confirmação é feita direto no aplicativo do seu banco.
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
            >
              <ProtoUiIcon name="content-copy" size={16} color={colors.acc} />
              <Text style={[styles.cchipText, { color: colors.ink }]} numberOfLines={1}>{step2ChipLabel}</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity onPress={() => setShowManualCode((p) => !p)} style={{ marginTop: 12 }}>
            <Text style={{ fontSize: 12, fontWeight: '600', color: colors.muted, textAlign: 'center' }}>
              {showManualCode ? 'Ocultar código manual' : 'Colar código manualmente'}
            </Text>
          </TouchableOpacity>
          {showManualCode && (
            <KeyPasteField
              label="Código da conexão"
              value={s.connectionItemId}
              onChangeText={(v) => s.updateConnectionItemId(v)}
              onPaste={s.pasteConnectionItemId}
            />
          )}
          <ActionButton
            icon="sync"
            label="Já autorizei · Atualizar"
            busy={s.busy}
            style={{ marginTop: 10 }}
            onPress={() => void s.completeConnectSync(s.connectionItemId)}
          />
          {s.error ? <ErrorText message={s.error} /> : null}
        </View>
      )}

      {/* PASSO 4: Finalizar */}
      {!showWebhookStep && s.step === '3' && (
        <View style={[styles.guideBox, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
          <Text style={[styles.guideBoxHeading, { color: colors.ink, fontSize: 18 }]}>
            4. Importar saldos
          </Text>
          <Text style={[styles.vp, { color: colors.muted, marginBottom: 14 }]}>
            Apenas leitura. Suas senhas bancárias nunca ficam salvas aqui.
          </Text>
          <ErrorText message={s.error} />
          <ActionButton
            primary
            icon="sync"
            label="Importar minhas contas"
            busy={s.busy}
            onPress={() => void s.completeConnectSync('')}
          />
          <ActionButton
            icon="bolt"
            label="Atualização em tempo real (opcional)"
            style={{ marginTop: 8 }}
            onPress={() => setShowWebhookStep(true)}
          />
        </View>
      )}

      {/* PASSO 5: Webhook (opcional) */}
      {showWebhookStep && (
        <View style={{ gap: 10 }}>
          <TouchableOpacity onPress={() => setShowWebhookStep(false)}>
            <Text style={{ fontSize: 13, fontWeight: '600', color: colors.muted }}>← Voltar</Text>
          </TouchableOpacity>
          <Text style={[styles.guideBoxHeading, { color: colors.ink, fontSize: 18 }]}>
            5. Atualização em tempo real (opcional)
          </Text>
          <FinanceWebhookCard />
          <ActionButton
            primary
            label="Concluir"
            onPress={() => {
              setShowWebhookStep(false);
              void s.completeConnectSync('');
            }}
          />
        </View>
      )}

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
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 22,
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
