import type { FinanceAccount } from '../types/finance';

export interface BankBrand {
  name: string;
  initials: string;
  color: string;
  textColor: string;
}

export interface CardVisualTheme {
  bankName: string;
  bgColors: readonly [string, string];
  glowColors: readonly [string, string];
  borderColor: string;
  accentColor: string;
  barTrackColor: string;
  barFillColor: string;
}

export function getCardVisualTheme(institutionName?: string, cardName?: string): CardVisualTheme {
  const norm = `${institutionName || ''} ${cardName || ''}`.toLowerCase();
  if (norm.includes('inter')) {
    return {
      bankName: 'Inter',
      bgColors: ['#3A1804', '#B84B00'],
      glowColors: ['rgba(255, 138, 30, 0.42)', 'rgba(255, 122, 0, 0)'],
      borderColor: 'rgba(255, 145, 56, 0.34)',
      accentColor: '#FF7A00',
      barTrackColor: 'rgba(255, 255, 255, 0.22)',
      barFillColor: '#FFF7ED',
    };
  }
  if (norm.includes('nubank') || /\bnu\b/.test(norm)) {
    return {
      bankName: 'Nubank',
      bgColors: ['#290645', '#730DC2'],
      glowColors: ['rgba(182, 92, 255, 0.40)', 'rgba(130, 10, 209, 0)'],
      borderColor: 'rgba(192, 132, 252, 0.34)',
      accentColor: '#9D34F5',
      barTrackColor: 'rgba(255, 255, 255, 0.22)',
      barFillColor: '#FAF5FF',
    };
  }
  if (norm.includes('itaú') || norm.includes('itau')) {
    return {
      bankName: 'Itaú',
      bgColors: ['#0C1C3D', '#183B7A'],
      glowColors: ['rgba(236, 112, 0, 0.36)', 'rgba(236, 112, 0, 0)'],
      borderColor: 'rgba(251, 146, 60, 0.28)',
      accentColor: '#EC7000',
      barTrackColor: 'rgba(255, 255, 255, 0.20)',
      barFillColor: '#FFFFFF',
    };
  }
  if (norm.includes('bradesco')) {
    return {
      bankName: 'Bradesco',
      bgColors: ['#2B0711', '#880B29'],
      glowColors: ['rgba(244, 63, 94, 0.35)', 'rgba(204, 9, 47, 0)'],
      borderColor: 'rgba(251, 113, 133, 0.30)',
      accentColor: '#CC092F',
      barTrackColor: 'rgba(255, 255, 255, 0.20)',
      barFillColor: '#FFFFFF',
    };
  }
  if (norm.includes('santander')) {
    return {
      bankName: 'Santander',
      bgColors: ['#2D0808', '#8E0E0E'],
      glowColors: ['rgba(248, 113, 113, 0.35)', 'rgba(236, 0, 0, 0)'],
      borderColor: 'rgba(252, 165, 165, 0.30)',
      accentColor: '#EC0000',
      barTrackColor: 'rgba(255, 255, 255, 0.20)',
      barFillColor: '#FFFFFF',
    };
  }
  if (norm.includes('brasil') || /\bbb\b/.test(norm)) {
    return {
      bankName: 'Banco do Brasil',
      bgColors: ['#091D48', '#003882'],
      glowColors: ['rgba(250, 204, 21, 0.30)', 'rgba(250, 204, 21, 0)'],
      borderColor: 'rgba(250, 204, 21, 0.28)',
      accentColor: '#FCE000',
      barTrackColor: 'rgba(255, 255, 255, 0.20)',
      barFillColor: '#FEF9C3',
    };
  }
  if (norm.includes('caixa')) {
    return {
      bankName: 'Caixa',
      bgColors: ['#071F3F', '#0056A3'],
      glowColors: ['rgba(56, 189, 248, 0.32)', 'rgba(0, 102, 179, 0)'],
      borderColor: 'rgba(125, 211, 252, 0.28)',
      accentColor: '#0066B3',
      barTrackColor: 'rgba(255, 255, 255, 0.20)',
      barFillColor: '#FFFFFF',
    };
  }
  if (norm.includes('c6')) {
    return {
      bankName: 'C6 Bank',
      bgColors: ['#131316', '#26262B'],
      glowColors: ['rgba(228, 228, 231, 0.20)', 'rgba(228, 228, 231, 0)'],
      borderColor: 'rgba(255, 255, 255, 0.16)',
      accentColor: '#A1A1AA',
      barTrackColor: 'rgba(255, 255, 255, 0.18)',
      barFillColor: '#F5F5F7',
    };
  }
  if (norm.includes('picpay')) {
    return {
      bankName: 'PicPay',
      bgColors: ['#062617', '#0C6139'],
      glowColors: ['rgba(52, 211, 153, 0.32)', 'rgba(17, 199, 111, 0)'],
      borderColor: 'rgba(110, 231, 183, 0.30)',
      accentColor: '#11C76F',
      barTrackColor: 'rgba(255, 255, 255, 0.20)',
      barFillColor: '#ECFDF5',
    };
  }
  return {
    bankName: institutionName || 'Cartão',
    bgColors: ['#14161C', '#1F2430'],
    glowColors: ['rgba(0, 245, 212, 0.22)', 'rgba(0, 245, 212, 0)'],
    borderColor: 'rgba(255, 255, 255, 0.14)',
    accentColor: '#0AA55C',
    barTrackColor: 'rgba(255, 255, 255, 0.18)',
    barFillColor: '#F5F5F7',
  };
}

export function isGenericPluggyName(name?: string): boolean {
  const n = (name || '').trim().toLowerCase();
  return !n || n === 'meu pluggy' || n === 'meupluggy' || n === 'pluggy' || n === 'banco conectado' || n === 'banco';
}

export function normalizeInstitutionName(raw?: string): string {
  const cleaned = (raw || '').trim();
  if (!cleaned) return '';
  if (isGenericPluggyName(cleaned)) return cleaned;
  const norm = cleaned.toLowerCase();
  if (norm.includes('nubank') || norm.includes('nu pagamentos') || /\bnu\b/.test(norm)) {
    return 'Nubank';
  }
  if (norm.includes('banco inter') || /\binter\b/.test(norm)) {
    return 'Inter';
  }
  if (norm.includes('itaú') || norm.includes('itau')) {
    return 'Itaú';
  }
  if (norm.includes('bradesco')) {
    return 'Bradesco';
  }
  if (norm.includes('santander')) {
    return 'Santander';
  }
  if (norm.includes('banco do brasil') || /\bbb\b/.test(norm)) {
    return 'Banco do Brasil';
  }
  if (norm.includes('caixa econ') || /\bcaixa\b/.test(norm)) {
    return 'Caixa';
  }
  if (norm.includes('c6')) {
    return 'C6 Bank';
  }
  if (norm.includes('picpay')) {
    return 'PicPay';
  }
  return cleaned;
}

export function resolveConnectionInstitutionName(
  connectionName: string | undefined,
  linkedAccounts: ReadonlyArray<{ institution_name?: string; name?: string }>,
): string {
  const normalizedConn = normalizeInstitutionName(connectionName);
  if (normalizedConn && !isGenericPluggyName(normalizedConn)) {
    return normalizedConn;
  }
  for (const acc of linkedAccounts) {
    const fromInst = normalizeInstitutionName(acc.institution_name);
    if (fromInst && !isGenericPluggyName(fromInst)) {
      return fromInst;
    }
    const fromName = normalizeInstitutionName(acc.name);
    if (
      fromName === 'Inter' ||
      fromName === 'Nubank' ||
      fromName === 'Itaú' ||
      fromName === 'Bradesco' ||
      fromName === 'Santander' ||
      fromName === 'Banco do Brasil' ||
      fromName === 'Caixa' ||
      fromName === 'C6 Bank' ||
      fromName === 'PicPay'
    ) {
      return fromName;
    }
  }
  return normalizedConn || 'Banco conectado';
}

export function resolveBankLogoId(name?: string): string | null {
  const n = (name || '').toLowerCase();
  if (n.includes('nubank') || n.includes('nu pagamentos') || /\bnu\b/.test(n)) return 'Nubank';
  if (n.includes('itaú') || n.includes('itau')) return 'Itaú';
  if (/\binter\b/.test(n) || n.includes('banco inter')) return 'Inter';
  if (n.includes('brasil') || /\bbb\b/.test(n)) return 'Banco do Brasil';
  if (n.includes('bradesco')) return 'Bradesco';
  if (n.includes('santander')) return 'Santander';
  if (n.includes('c6')) return 'C6 Bank';
  if (n.includes('caixa')) return 'Caixa';
  return null;
}

export function getBankBrand(institutionName?: string): BankBrand {
  const norm = (institutionName || '').toLowerCase();
  if (norm.includes('nubank') || norm.includes('nu pagamentos') || /\bnu\b/.test(norm)) {
    return { name: 'Nubank', initials: 'nu', color: '#820AD1', textColor: '#FFFFFF' };
  }
  if (norm.includes('itaú') || norm.includes('itau')) {
    return { name: 'Itaú', initials: 'IT', color: '#EC7000', textColor: '#FFFFFF' };
  }
  if (/\binter\b/.test(norm) || norm.includes('banco inter')) {
    return { name: 'Inter', initials: 'IN', color: '#FF7A00', textColor: '#FFFFFF' };
  }
  if (norm.includes('bradesco')) {
    return { name: 'Bradesco', initials: 'BR', color: '#CC092F', textColor: '#FFFFFF' };
  }
  if (norm.includes('brasil') || /\bbb\b/.test(norm)) {
    return { name: 'BB', initials: 'BB', color: '#003882', textColor: '#FCE000' };
  }
  if (norm.includes('santander')) {
    return { name: 'Santander', initials: 'SAN', color: '#EA1D2C', textColor: '#FFFFFF' };
  }
  if (norm.includes('caixa')) {
    return { name: 'Caixa', initials: 'CX', color: '#0066B3', textColor: '#FFFFFF' };
  }
  if (norm.includes('c6')) {
    return { name: 'C6 Bank', initials: 'C6', color: '#1B1B1B', textColor: '#FFFFFF' };
  }
  if (norm.includes('picpay')) {
    return { name: 'PicPay', initials: 'PP', color: '#11C76F', textColor: '#FFFFFF' };
  }
  return {
    name: institutionName || 'Banco',
    initials: (institutionName || 'BK').slice(0, 2).toUpperCase(),
    color: '#0D9488',
    textColor: '#FFFFFF',
  };
}

export function partitionBankAccounts(accounts: FinanceAccount[]): {
  bankAccounts: FinanceAccount[];
  creditAccounts: FinanceAccount[];
  totalBankBalance: number;
} {
  const bankAccounts = accounts.filter(
    (a) => a.account_type === 'BANK' || !a.account_type
  );
  const creditAccounts = accounts.filter((a) => a.account_type === 'CREDIT');
  const totalBankBalance = bankAccounts.reduce((acc, a) => acc + (a.balance || 0), 0);

  return {
    bankAccounts,
    creditAccounts,
    totalBankBalance,
  };
}
