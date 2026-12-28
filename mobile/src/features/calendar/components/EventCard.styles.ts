import { StyleSheet } from 'react-native';
import { tokens } from '../../../theme/tokens';

export const styles = StyleSheet.create({
  // .allday: pill de dia inteiro
  allDayPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 0,
    marginBottom: 8,
  },
  allDayText: {
    flex: 1,
    fontSize: 13,
    fontFamily: tokens.typography.family.semibold,
  },
  allDayDelete: {
    padding: 2,
  },
  allDayBtn: {
    padding: 2,
  },

  // .ev: container de evento com coluna horária
  evRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 10,
    marginBottom: 8,
  },
  tmCol: {
    width: 42,
    alignItems: 'flex-end',
    paddingTop: 11,
    flexShrink: 0,
  },
  tmStart: {
    fontSize: 12.5,
    fontFamily: tokens.typography.family.semibold,
    lineHeight: 15,
  },
  tmEnd: {
    fontSize: 11.5,
    fontFamily: tokens.typography.family.medium,
    lineHeight: 14,
    marginTop: 1,
  },

  // .evc: card de evento (.evc v5 sem borda, raio 20)
  evcCard: {
    flex: 1,
    minWidth: 0,
    borderRadius: 20,
    paddingVertical: 13,
    paddingHorizontal: 15,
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
    fontSize: 16,
    fontFamily: tokens.typography.family.semibold,
    lineHeight: 21,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
    flexWrap: 'wrap',
  },
  metaCat: { fontSize: 12, fontFamily: tokens.typography.family.semibold },
  metaText: { fontSize: 12, fontFamily: tokens.typography.family.regular },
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

  // .next: linha de próximo evento
  nextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
  },
  dbBadge: {
    width: 42,
    height: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  dbDay: {
    fontFamily: tokens.typography.family.montserratBold,
    fontSize: 17,
    lineHeight: 19,
  },
  dbMonth: {
    fontFamily: tokens.typography.family.semibold,
    fontSize: 10,
    letterSpacing: 0.5,
    marginTop: 1,
  },
  nextTextCol: {
    flex: 1,
    minWidth: 0,
  },
  nextTitle: {
    fontSize: 15,
    fontFamily: tokens.typography.family.semibold,
  },
});
