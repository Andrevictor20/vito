import { StyleSheet } from 'react-native';

export const financeScreenStyles = StyleSheet.create({
  container: {
    flex: 1,
  },
  switcherWrap: {
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 8,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 132,
  },
  loadingCard: {
    padding: 22,
    alignItems: 'flex-start',
    marginTop: 6,
    marginBottom: 10,
  },
  loadingSub: {
    fontFamily: 'Geist',
    fontSize: 13.5,
    lineHeight: 20,
    marginTop: 10,
  },
  secHeader: {
    marginTop: 14,
    marginBottom: 10,
  },
  secTitle: {
    fontFamily: 'Geist_500Medium',
    fontSize: 17,
    fontWeight: '500',
    letterSpacing: -0.3,
  },
  exScroll: {
    gap: 8,
    paddingBottom: 8,
  },
  exChip: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exChipText: {
    fontFamily: 'Geist_500Medium',
    fontSize: 13,
    fontWeight: '500',
  },
});
