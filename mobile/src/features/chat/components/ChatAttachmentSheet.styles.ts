import { StyleSheet } from 'react-native';

export const attachMenuStyles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
    paddingHorizontal: 16,
    paddingBottom: 178,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.32)',
  },
  popover: {
    width: '76%',
    maxWidth: 296,
    borderRadius: 24,
    paddingVertical: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 48,
  },
  iconBadge: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  rowLabel: {
    fontFamily: 'Inter_500Medium',
    fontSize: 15,
    flex: 1,
  },
  rowMeta: {
    fontFamily: 'Inter_400Regular', fontSize: 12,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 4,
    marginHorizontal: 12,
  },
  subHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginBottom: 4,
  },
  subTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 13.5,
    flex: 1,
  },
  connectorsList: {
    maxHeight: 240,
  },
  emptyConnectors: {
    fontFamily: 'Inter_400Regular', fontSize: 13,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
});
