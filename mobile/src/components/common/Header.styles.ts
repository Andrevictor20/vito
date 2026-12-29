import { StyleSheet } from 'react-native';

export const headerStyles = StyleSheet.create({
  headerWrapper: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 8,
    zIndex: 4,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headCentered: {
    alignItems: 'center',
  },
  leftSlot: {
    justifyContent: 'center',
  },
  chatTitleSlot: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  chatHeaderLabel: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '600',
    letterSpacing: 0,
  },
  titleSlot: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  titleSlotCenter: {
    alignItems: 'center',
  },
  flexEmpty: {
    flex: 1,
  },
  titleContainer: {
    justifyContent: 'center',
  },
  h1Title: {
    fontFamily: 'Inter_500Medium',
    fontSize: 28,
    lineHeight: 33,
    letterSpacing: -0.56,
    fontWeight: '500',
  },
  titleCenter: {
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: 'Inter_500Medium',
    fontSize: 14,
    lineHeight: 20,
    marginTop: 3,
    fontWeight: '500',
  },
  subtitleCenter: {
    textAlign: 'center',
  },
  acts: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  avatarBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarBtnText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0,
  },
  searchSection: {
    marginTop: 12,
  },
  searchBar: {
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: {
    flex: 1,
    height: 44,
    fontFamily: 'Inter_400Regular',
    fontSize: 16,
    paddingVertical: 0,
  },
  filterTuneBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
