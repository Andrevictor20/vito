import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

const FINANCE_DIR = path.resolve(__dirname, '../..');

describe('Finance UI polish & silent sync', () => {
  it('FinanceBanksTab não duplica botão de conectar banco nem exibe banner no estado vazio', () => {
    const src = fs.readFileSync(path.join(FINANCE_DIR, 'components/lens/FinanceBanksTab.tsx'), 'utf8');
    assert.match(src, /bankRows\.length\s*>\s*0\s*\?\s*\(\s*<FinancePluggyBanner/);
    assert.match(src, /bankRows\.length\s*>\s*0\s*\?\s*\(\s*<View style=\{styles\.splitWrap\}>/);
  });

  it('FinanceCardsTab não duplica CTA de conectar banco no estado vazio', () => {
    const src = fs.readFileSync(path.join(FINANCE_DIR, 'components/lens/FinanceCardsTab.tsx'), 'utf8');
    assert.match(src, /accounts\.length\s*>\s*0\s*\?\s*\(\s*<FinancePluggyBanner/);
    assert.match(src, /cards\.length\s*>\s*0\s*\?\s*\(\s*<Pressable/);
  });

  it('FinanceGoalsTab não duplica botão Nova meta no estado vazio', () => {
    const src = fs.readFileSync(path.join(FINANCE_DIR, 'components/lens/FinanceGoalsTab.tsx'), 'utf8');
    assert.match(src, /goals\.length\s*>\s*0\s*\?\s*\(\s*<View style=\{styles\.fabRow\}>/);
  });

  it('financeSyncRunner não agenda notificação local ao sincronizar finanças', () => {
    const src = fs.readFileSync(path.join(FINANCE_DIR, 'services/financeSyncRunner.ts'), 'utf8');
    assert.doesNotMatch(src, /scheduleNotificationAsync/);
    assert.doesNotMatch(src, /Finanças atualizadas/);
  });

  it('pluggySync e useFinanceLensData liberam histórico completo de transações', () => {
    const syncSrc = fs.readFileSync(path.join(FINANCE_DIR, 'services/pluggySync.ts'), 'utf8');
    assert.match(syncSrc, /pageSize=500/);
    assert.match(syncSrc, /pagesFetched\s*<\s*50/);

    const hookSrc = fs.readFileSync(path.join(FINANCE_DIR, 'hooks/useFinanceLensData.ts'), 'utf8');
    assert.match(hookSrc, /getTransactions\(2500,\s*0\)/);
  });
});
