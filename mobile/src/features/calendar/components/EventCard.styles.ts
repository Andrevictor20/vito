import { StyleSheet } from 'react-native';
import { tokens } from '../../../theme/tokens';

export const styles = StyleSheet.create({
  // .allday: linha flat de dia inteiro (DS v6)
  allDayPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 0,
    borderRadius: 0,
    borderWidth: 0,
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginBottom: 0,
  },
  allDayTextCol: {
    flex: 1,
    minWidth: 0,
  },
  allDayText: {
    fontSize: 14,
    fontFamily: tokens.typography.family.medium,
  },
  financeDesc: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: tokens.typography.family.regular,
    marginTop: 2,
  },
  allDayDelete: {
    padding: 2,
  },
  allDayBtn: {
    padding: 2,
  },

  // .ev: linha flat de evento com coluna horária (DS v6)
  evRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 13,
    paddingHorizontal: 0,
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginBottom: 0,
  },
  tmCol: {
    width: 44,
    alignItems: 'flex-end',
    paddingTop: 0,
    flexShrink: 0,
  },
  tmStart: {
    fontSize: 12.5,
    fontFamily: tokens.typography.family.medium,
    lineHeight: 16,
    fontVariant: ['tabular-nums'],
  },
  tmEnd: {
    fontSize: 11.5,
    fontFamily: tokens.typography.family.regular,
    lineHeight: 15,
    marginTop: 1,
    fontVariant: ['tabular-nums'],
  },

  // .evc: conteúdo flat do evento (sem card nem borda lateral)
  evcCard: {
    flex: 1,
    minWidth: 0,
    borderRadius: 0,
    paddingVertical: 0,
    paddingHorizontal: 0,
    borderLeftWidth: 0,
    borderWidth: 0,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  evcContent: {
    flex: 1,
    minWidth: 0,
  },
  evcTitle: {
    fontSize: 15.5,
    fontFamily: tokens.typography.family.medium,
    lineHeight: 21,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
    flexWrap: 'wrap',
  },
  metaDot: { width: 6, height: 6, borderRadius: 3, flexShrink: 0 },
  catBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 0,
    paddingVertical: 0,
    borderRadius: 0,
  },
  metaCat: { fontSize: 11, fontFamily: tokens.typography.family.medium },
  metaText: { fontSize: 12, fontFamily: tokens.typography.family.regular, fontVariant: ['tabular-nums'] },
  inlineMeta: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  evcActions: {
    marginLeft: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
  },
  aiSparkBtn: { padding: 3 },
  aiSparkBtnSmall: { padding: 2 },
  actionRowSmall: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  deleteBtn: { padding: 3 },
  deleteBtnSmall: { padding: 2 },

  // .next: linha flat de próximo evento (DS v6)
  nextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  dbBadge: {
    width: 42,
    height: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  dbDay: {
    fontFamily: tokens.typography.family.semibold,
    fontSize: 15,
    lineHeight: 18,
    fontVariant: ['tabular-nums'],
  },
  dbMonth: {
    fontFamily: tokens.typography.family.medium,
    fontSize: 10.5,
    letterSpacing: 0,
    textTransform: 'none',
    marginTop: 1,
  },
  nextTextCol: {
    flex: 1,
    minWidth: 0,
  },
  nextTitle: {
    fontSize: 15,
    fontFamily: tokens.typography.family.medium,
  },
});
