import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../../../context/ThemeContext';
import { IntegrationAppIcon } from '../../../profile/components/IntegrationAppIcon';
import { ChatCardPayload } from '../../../../types';

export interface GmailInboxEmailItem {
  from?: string;
  subject?: string;
  snippet?: string;
  date?: string;
}

export interface GmailInboxInlineCardProps {
  card: ChatCardPayload;
}

function parseEmailItems(raw: unknown): GmailInboxEmailItem[] {
  if (!Array.isArray(raw)) return [];
  const out: GmailInboxEmailItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    out.push({
      from: typeof rec.from === 'string' ? rec.from.trim() : undefined,
      subject: typeof rec.subject === 'string' ? rec.subject.trim() : undefined,
      snippet: typeof rec.snippet === 'string' ? rec.snippet.trim() : undefined,
      date: typeof rec.date === 'string' ? rec.date.trim() : undefined,
    });
    if (out.length >= 5) break;
  }
  return out;
}

export const GmailInboxInlineCard: React.FC<GmailInboxInlineCardProps> = ({ card }) => {
  const { colors } = useTheme();
  const emails = parseEmailItems(card.data?.emails);
  const count = typeof card.data?.count === 'number' ? card.data.count : emails.length;

  return (
    <View style={[styles.card, { backgroundColor: colors.surf, borderColor: colors.line }]}>
      <View style={styles.header}>
        <View style={[styles.iconChip, { backgroundColor: '#FFFFFF' }]}>
          <IntegrationAppIcon id="gmail" name="Gmail" color={colors.red} size={20} />
        </View>
        <View style={styles.headerText}>
          <Text style={[styles.eyebrow, { color: colors.red }]}>GMAIL · CAIXA DE ENTRADA</Text>
          <Text style={[styles.title, { color: colors.ink }]} numberOfLines={1}>
            {card.title || 'Últimos e-mails'}
          </Text>
        </View>
        {count > 0 && (
          <View style={[styles.badge, { backgroundColor: colors.redBg }]}>
            <Text style={[styles.badgeText, { color: colors.red }]}>{count}</Text>
          </View>
        )}
      </View>

      {emails.length > 0 ? (
        <View style={styles.list}>
          {emails.map((email, idx) => (
            <View
              key={`${email.from || 'mail'}-${email.subject || idx}-${idx}`}
              style={[
                styles.row,
                idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
              ]}
            >
              <View style={styles.rowTop}>
                <Text style={[styles.sender, { color: colors.ink }]} numberOfLines={1}>
                  {email.from || 'Remetente desconhecido'}
                </Text>
                {!!email.date && (
                  <Text style={[styles.date, { color: colors.muted }]} numberOfLines={1}>
                    {email.date}
                  </Text>
                )}
              </View>
              <Text style={[styles.subject, { color: colors.ink }]} numberOfLines={1}>
                {email.subject || 'Sem assunto'}
              </Text>
              {!!email.snippet && (
                <Text style={[styles.snippet, { color: colors.muted }]} numberOfLines={2}>
                  {email.snippet}
                </Text>
              )}
            </View>
          ))}
        </View>
      ) : (
        !!card.subtitle && (
          <Text style={[styles.snippet, { color: colors.muted }]}>{card.subtitle}</Text>
        )
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    marginTop: 8,
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
    gap: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconChip: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  headerText: {
    flex: 1,
    gap: 1,
  },
  eyebrow: {
    fontFamily: 'Geist_700Bold',
    fontSize: 10,
    letterSpacing: 0.6,
  },
  title: {
    fontFamily: 'Geist_600SemiBold',
    fontSize: 14.5,
  },
  badge: {
    minWidth: 24,
    height: 24,
    paddingHorizontal: 7,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontFamily: 'Geist_700Bold',
    fontSize: 11.5,
    fontVariant: ['tabular-nums'],
  },
  list: {
    gap: 0,
  },
  row: {
    paddingVertical: 9,
    gap: 2,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sender: {
    fontFamily: 'Geist_700Bold',
    fontSize: 13,
    flex: 1,
  },
  date: {
    fontFamily: 'Geist_400Regular',
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  subject: {
    fontFamily: 'Geist_600SemiBold',
    fontSize: 12.5,
  },
  snippet: {
    fontFamily: 'Geist_400Regular',
    fontSize: 12,
    lineHeight: 16,
  },
});
