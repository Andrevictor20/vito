import React from 'react';
import { useTheme } from '../../../../context/ThemeContext';
import { TransactionSemanticBadge } from './FinanceSemanticIcons';

interface MerchantBrandIconProps {
  name?: string | null;
  category?: string | null;
  size?: number;
  isCredit?: boolean;
}

export const MerchantBrandIcon: React.FC<MerchantBrandIconProps> = ({
  name,
  category,
  size = 38,
  isCredit = false,
}) => {
  const { isDark } = useTheme();
  const raw = (name ?? '').toLowerCase();
  const cat = (category ?? '').toLowerCase();
  const isPix = raw.includes('pix') || (raw.includes('transferência') && cat.includes('transfer'));

  return (
    <TransactionSemanticBadge
      merchant={name || undefined}
      category={category || undefined}
      isCredit={isCredit}
      isPix={isPix}
      isDark={isDark}
      size={size}
      rounded
    />
  );
};
