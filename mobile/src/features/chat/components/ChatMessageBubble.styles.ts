import { StyleSheet } from 'react-native';
import { tokens, MD3Shapes } from '../../../theme/tokens';

export const chatMessageBubbleStyles = StyleSheet.create({
  messageRow: {
    width: '100%',
    marginBottom: 20,
  },
  messageRowUser: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginBottom: 16,
  },
  messageRowVito: {
    flexDirection: 'column',
    alignItems: 'stretch',
    alignSelf: 'stretch',
  },
  // Container de Vito: borderless, ocupa 100% da largura útil sem constrições laterais
  vitoResponseContainer: {
    width: '100%',
    alignSelf: 'stretch',
    paddingHorizontal: 0,
    paddingVertical: 2,
  },
  // Balão do usuário: pílula moderna e discreta
  bubbleUser: {
    maxWidth: '84%',
    alignSelf: 'flex-end',
    borderRadius: 22,
    borderBottomRightRadius: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
  },
  messageTextUser: {
    fontFamily: 'Geist',
    fontSize: 15,
    lineHeight: 21,
    letterSpacing: -0.08,
  },
  messageTextVito: {
    fontFamily: 'Geist',
    fontSize: 15,
    lineHeight: 22,
    letterSpacing: -0.08,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginTop: 6,
    gap: 5,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 32,
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    marginRight: 4,
  },
  actionButtonText: {
    fontSize: 11,
    fontWeight: '600',
  },
  timestampUser: {
    fontSize: 11,
    opacity: 0.7,
  },
  voiceTextRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  imageAttachment: {
    width: '100%',
    height: 180,
    borderRadius: MD3Shapes.medium,
    marginBottom: tokens.spacing.sm,
  },
  inlineEditContainer: {
    width: '100%',
    minWidth: 220,
    marginTop: 2,
    marginBottom: 4,
  },
  inlineEditInput: {
    borderWidth: 1,
    borderRadius: MD3Shapes.medium,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 15,
    lineHeight: 22,
    textAlignVertical: 'top',
    minHeight: 56,
  },
  inlineEditActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  inlineEditButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: MD3Shapes.full,
    gap: 4,
  },
  inlineEditCancelButton: {
    backgroundColor: 'rgba(0, 0, 0, 0.08)',
  },
  inlineEditSaveButton: {
    elevation: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
  },
  inlineEditButtonText: {
    fontSize: 12,
  },
  byokWarnBox: {
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  byokWarnText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
  },
  byokWarnBtn: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  byokWarnLink: {
    fontSize: 12,
    fontWeight: '700',
  },
});
