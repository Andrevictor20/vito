import { cn } from '../../utils/cn';

export interface CurrencyValueProps {
  value: number;
  currency?: string;
  signed?: boolean;
  tone?: 'default' | 'income' | 'expense';
  hideCurrency?: boolean;
  className?: string;
}

export function CurrencyValue({
  value,
  currency = 'BRL',
  signed = false,
  tone = 'default',
  hideCurrency = false,
  className,
}: CurrencyValueProps) {
  const absValue = Math.abs(value);
  const formatter = new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  const parts = formatter.formatToParts(absValue);
  const currencySymbol = parts.find((p) => p.type === 'currency')?.value ?? 'R$';
  const integerPart = parts
    .filter((p) => p.type === 'integer' || p.type === 'group')
    .map((p) => p.value)
    .join('');
  const decimalSeparator = parts.find((p) => p.type === 'decimal')?.value ?? ',';
  const fractionPart = parts.find((p) => p.type === 'fraction')?.value ?? '00';

  const sign = signed ? (value > 0 ? '+' : value < 0 ? '-' : '') : value < 0 ? '-' : '';
  const isIncome = tone === 'income' || (signed && value > 0);

  return (
    <span
      className={cn(
        'inline-flex items-baseline tabular-nums font-medium tracking-tight',
        isIncome
          ? 'text-[var(--emerald-fg)] dark:text-[var(--emerald)]'
          : 'text-[var(--text-primary)]',
        className
      )}
    >
      {sign && <span className="mr-0.5">{sign}</span>}
      {!hideCurrency && (
        <span className="mr-1 text-[0.78em] font-normal text-[var(--text-secondary)]">
          {currencySymbol}
        </span>
      )}
      <span>{integerPart}</span>
      <sup className="ml-[0.04em] text-[0.68em] align-super font-normal opacity-80">
        {decimalSeparator}
        {fractionPart}
      </sup>
    </span>
  );
}
