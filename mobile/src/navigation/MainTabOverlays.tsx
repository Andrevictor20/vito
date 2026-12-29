import React from 'react';
import { StyleSheet } from 'react-native';
import { HeaderRoundButton, SubScreenHeader } from '../components/common/Header';
import { SectionTransition } from '../components/common/SectionTransition';
import { BookingScreen } from '../features/calendar/screens/BookingScreen';
import { VitoSheet } from '../components/ui/VitoSheet';
import { FeedScreen } from '../features/feed/screens/FeedScreen';
import { ProfileScreen } from '../features/profile/screens/ProfileScreen';
import { api } from '../services/api';
import { chatPromptBus, tabNavigationBus } from '../services/dataSync';

export type OverlaySubScreen = 'booking' | 'profile' | 'notifications' | null;

interface MainTabOverlaysProps {
  overlaySubScreen: OverlaySubScreen;
  reduceMotion: boolean;
  backgroundColor: string;
  refreshing: boolean;
  onRefresh: () => void;
  onDataChanged: (isSilent?: boolean) => Promise<void>;
  onClose: () => void;
  onOpenChat: () => void;
  onBookingSubViewChange: (inSubView: boolean) => void;
}

export const MainTabOverlays: React.FC<MainTabOverlaysProps> = ({
  overlaySubScreen,
  reduceMotion,
  backgroundColor,
  refreshing,
  onRefresh,
  onDataChanged,
  onClose,
  onOpenChat,
  onBookingSubViewChange,
}) => (
  <>
    {/* Sub-telas pushed fora da dock: Booking (#open-book), Perfil (AV) e Notificações */}
    <SectionTransition
      visible={overlaySubScreen === 'booking'}
      mode="push"
      reduceMotion={reduceMotion}
      style={[styles.overlaySubScreen, { backgroundColor }]}
    >
      <SubScreenHeader
        title="Agendamentos"
        subtitle="Links e votações de horário"
        onPressBack={onClose}
        rightAction={
          <HeaderRoundButton
            icon="add"
            variant="primary"
            onPress={() => {
              onClose();
              onOpenChat();
            }}
            accessibilityLabel="Novo link"
            size={20}
          />
        }
      />
      <BookingScreen onSubViewChange={onBookingSubViewChange} />
    </SectionTransition>

    <SectionTransition
      visible={overlaySubScreen === 'profile'}
      mode="push"
      reduceMotion={reduceMotion}
      style={[styles.overlaySubScreen, { backgroundColor }]}
    >
      <SubScreenHeader
        title="Perfil"
        subtitle="Conta, autonomia e integrações"
        onPressBack={onClose}
      />
      <ProfileScreen
        refreshing={refreshing}
        onRefresh={onRefresh}
        onDataChanged={onDataChanged}
      />
    </SectionTransition>

    <VitoSheet
      visible={overlaySubScreen === 'notifications'}
      onClose={onClose}
      title="Notificações"
      subtitle="Feed do Vito · o que mudou e o que pede decisão"
    >
      <FeedScreen
        client={api}
        variant="sheet"
        onBack={onClose}
        onOpenChat={(_conversationId, injectedPrompt) => {
          onClose();
          onOpenChat();
          if (injectedPrompt) {
            chatPromptBus.askAssistant(injectedPrompt);
          }
        }}
        onOpenSpace={(_slug) => {
          onClose();
          tabNavigationBus.notify('chat');
        }}
      />
    </VitoSheet>
  </>
);

const styles = StyleSheet.create({
  overlaySubScreen: {
    ...StyleSheet.absoluteFill,
    zIndex: 110,
  },
});
