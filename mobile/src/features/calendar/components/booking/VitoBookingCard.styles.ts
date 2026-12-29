import { StyleSheet } from 'react-native';
import { tokens } from '../../../../theme/tokens';

export const styles = StyleSheet.create({
  bcard: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    marginBottom: 10,
  },
  rtop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  chip: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleWrap: {
    flex: 1,
  },
  title: {
    fontFamily: 'Inter_400Regular', fontSize: 15.5,
    lineHeight: 20,
  },
  pillst: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 10,
  },
  pillDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  pillstText: {
    fontFamily: 'Inter_400Regular', fontSize: 12,
  },
  meta: {
    fontSize: 13,
    marginTop: 10,
    fontFamily: tokens.typography.family.regular,
  },
  bdesc: {
    fontSize: 13.5,
    marginTop: 6,
    fontFamily: tokens.typography.family.regular,
  },
  okb: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  okbText: {
    fontFamily: 'Inter_400Regular', fontSize: 13.5,
  },
  urlBox: {
    marginTop: 10,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  urlText: {
    fontSize: 12.5,
    fontFamily: tokens.typography.family.regular,
  },
  brow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
  },
  rbs: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bbtn: {
    flex: 1,
    height: 42,
    borderRadius: 21,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 12,
  },
  bbtnPrimary: {},
  bbtnGhost: {
    borderWidth: 1.5,
  },
  bbtnText: {
    fontFamily: 'Inter_400Regular', fontSize: 14,
  },
  menu: {
    marginTop: 8,
    borderWidth: 1,
    borderRadius: 14,
    overflow: 'hidden',
  },
  menuItem: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
  },
  menuItemText: {
    fontSize: 14,
    fontFamily: tokens.typography.family.medium,
  },
});
