import React, { forwardRef } from 'react';
import * as SwitchPrimitive from '@radix-ui/react-switch';
import { Check, X } from 'lucide-react';
import { cn } from '../../utils/cn';

export interface SwitchProps
  extends Omit<React.ComponentPropsWithoutRef<typeof SwitchPrimitive.Root>, 'onChange'> {
  onChange?: (checked: boolean) => void;
  showIcons?: boolean;
}

export const Switch = forwardRef<React.ElementRef<typeof SwitchPrimitive.Root>, SwitchProps>(
  ({ className, checked, onCheckedChange, onChange, showIcons = false, ...props }, ref) => {
    const handleCheckedChange = (next: boolean) => {
      onCheckedChange?.(next);
      onChange?.(next);
    };

    return (
      <SwitchPrimitive.Root
        ref={ref}
        checked={checked}
        onCheckedChange={handleCheckedChange}
        className={cn(
          'peer inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors duration-200',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sky)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-surface)]',
          'disabled:cursor-not-allowed disabled:opacity-50',
          'data-[state=checked]:bg-[var(--text-primary)] data-[state=unchecked]:bg-[var(--bg-surface-alt)]',
          'data-[state=unchecked]:border-[var(--border-hairline)]',
          className
        )}
        {...props}
      >
        <SwitchPrimitive.Thumb
          className={cn(
            'pointer-events-none flex h-5 w-5 items-center justify-center rounded-full bg-[var(--bg-surface)] shadow-sm transition-[transform] duration-200',
            'data-[state=checked]:translate-x-5 data-[state=unchecked]:translate-x-0',
            'text-[var(--text-primary)]'
          )}
        >
          {showIcons && checked && <Check className="h-3 w-3 stroke-[3]" aria-hidden="true" />}
          {showIcons && !checked && <X className="h-2.5 w-2.5 stroke-[3] text-[var(--text-secondary)]" aria-hidden="true" />}
        </SwitchPrimitive.Thumb>
      </SwitchPrimitive.Root>
    );
  }
);

Switch.displayName = 'Switch';
