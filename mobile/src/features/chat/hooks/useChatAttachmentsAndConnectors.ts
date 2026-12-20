import { useEffect, useState } from 'react';
import { navigateToIntegrations } from '../../../navigation/navigationRef';
import type { ChatAttachmentOption } from '../components/ChatAttachmentSheet';
import { pickChatImageAttachment } from '../utils/chatAttachmentHelper';
import { pickChatFileAttachment } from '../utils/chatFileAttachment';
import type { ConnectorMentionItem } from '../utils/chatConnectorMention';
import {
  getCachedIntegrationsSnapshot,
  refreshIntegrationsSnapshot,
  subscribeIntegrationsSnapshot,
} from '../../profile/services/integrationsSummaryStore';

export interface PickedChatAttachment {
  uri: string;
  base64?: string;
  mime?: string;
  name?: string;
  kind?: 'image' | 'file';
}

export function useChatAttachmentsAndConnectors(
  loading: boolean,
  imagePickerModule: typeof import('expo-image-picker') | null,
  clearSelectedImage: () => void
) {
  const [pickedAttachment, setPickedAttachment] = useState<PickedChatAttachment | null>(null);
  const [connectors, setConnectors] = useState<ConnectorMentionItem[]>([]);
  const [activeConnectors, setActiveConnectors] = useState<ConnectorMentionItem[]>([]);

  useEffect(() => {
    let alive = true;
    const apply = (snap: { connectors: ConnectorMentionItem[] } | null) => {
      if (alive && snap && Array.isArray(snap.connectors)) {
        setConnectors(snap.connectors);
      }
    };
    void getCachedIntegrationsSnapshot().then(apply);
    void refreshIntegrationsSnapshot().then(apply).catch(() => null);
    const unsub = subscribeIntegrationsSnapshot(apply);
    return () => {
      alive = false;
      unsub();
    };
  }, []);

  const clearAttachments = () => {
    clearSelectedImage();
    setPickedAttachment(null);
  };

  const addActiveConnector = (connector: ConnectorMentionItem) => {
    setActiveConnectors((prev) =>
      prev.some((c) => c.id === connector.id) ? prev : [...prev, connector]
    );
  };

  const removeActiveConnector = (connectorId: string) => {
    setActiveConnectors((prev) => prev.filter((c) => c.id !== connectorId));
  };

  const clearActiveConnectors = () => setActiveConnectors([]);

  const handleAttachmentOption = async (option: ChatAttachmentOption) => {
    if (loading) return;
    if (option === 'integrations') {
      navigateToIntegrations();
      return;
    }
    if (option === 'file') {
      const pickedFile = await pickChatFileAttachment();
      if (pickedFile) setPickedAttachment(pickedFile);
      return;
    }
    if (option === 'camera' || option === 'gallery') {
      const picked = await pickChatImageAttachment(option, imagePickerModule);
      if (picked) setPickedAttachment({ ...picked, kind: 'image' });
    }
  };

  return {
    pickedAttachment,
    connectors,
    activeConnectors,
    clearAttachments,
    addActiveConnector,
    removeActiveConnector,
    clearActiveConnectors,
    handleAttachmentOption,
  };
}
