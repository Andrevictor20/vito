import React, { useMemo, useState } from 'react';
import { Alert } from 'react-native';
import { MascotStudioModal } from '../../../components/mascot/MascotStudioModal';
import { useMascotSkin } from '../../../context/MascotSkinContext';
import { useBots } from '../../routines/hooks/useRoutines';
import { VitoActionsSheet } from '../../routines/components/VitoActionsSheet';
import { usePendingItems } from '../../tasks/hooks/usePendingItems';
import type { BotPendingApproval, PendingResolutionDecision } from '../../routines/types/routines';

export function useChatPendingActionsState(userId?: string) {
  const { bots, resolvePending } = useBots(userId);
  const pendingStore = usePendingItems();
  const [resolvingId, setResolvingId] = useState<string | null>(null);

  const approvals = useMemo(
    () =>
      bots.flatMap((bot) =>
        (bot.pending ?? []).map((pending) => ({ bot, pending }))
      ),
    [bots]
  );

  const pendingItems = useMemo(
    () => pendingStore.items.filter((item) => item.status !== 'done'),
    [pendingStore.items]
  );

  const totalPendingCount = approvals.length + pendingItems.length;

  const handleApproveRoutine = async (
    botId: string,
    pending: BotPendingApproval,
    decision: PendingResolutionDecision
  ) => {
    setResolvingId(pending.confirmation_id);
    try {
      await resolvePending(botId, pending.confirmation_id, decision, pending.always_ask);
    } catch (err) {
      Alert.alert(
        'Não permitido',
        err instanceof Error ? err.message : 'Não foi possível resolver esta aprovação.'
      );
    } finally {
      setResolvingId(null);
    }
  };

  return {
    approvals,
    pendingItems,
    totalPendingCount,
    resolvingId,
    handleApproveRoutine,
    dismissPendingItem: (id: string) => void pendingStore.remove(id),
  };
}

export interface ChatMascotAndActionsOverlaysProps {
  mascotStudioVisible: boolean;
  onCloseMascotStudio: () => void;
  actionsSheetVisible: boolean;
  onCloseActionsSheet: () => void;
  state: ReturnType<typeof useChatPendingActionsState>;
  onResolveWithVito: (prompt: string) => void;
}

export const ChatMascotAndActionsOverlays: React.FC<ChatMascotAndActionsOverlaysProps> = ({
  mascotStudioVisible,
  onCloseMascotStudio,
  actionsSheetVisible,
  onCloseActionsSheet,
  state,
  onResolveWithVito,
}) => {
  const { skin, setSkin } = useMascotSkin();

  return (
    <>
      <MascotStudioModal
        visible={mascotStudioVisible}
        onClose={onCloseMascotStudio}
        initialSkin={skin}
        onSaveSkin={setSkin}
      />

      <VitoActionsSheet
        visible={actionsSheetVisible}
        onClose={onCloseActionsSheet}
        approvals={state.approvals}
        pendingItems={state.pendingItems}
        resolvingId={state.resolvingId}
        onApproveRoutine={state.handleApproveRoutine}
        onResolveWithVito={onResolveWithVito}
        onDismissPendingItem={(item) => state.dismissPendingItem(item.id)}
      />
    </>
  );
};
