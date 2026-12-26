import React from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { VitoGlassSurface } from '../../../components/glass';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import {
  ConnectionTier,
  ConnectionView,
  PublicProfile,
  TIER_LABELS,
} from '../services/collaborationsApi';
import { styles } from './CollaborationsModal.styles';

interface NetworkTabContentProps {
  searchQuery: string;
  onChangeSearchQuery: (v: string) => void;
  onSearch: () => void;
  searchResult: PublicProfile | null;
  searchEmpty: boolean;
  onRequestConnect: (handle: string) => void;
  pendingIncoming: ConnectionView[];
  pendingOutgoing: ConnectionView[];
  acceptedConns: ConnectionView[];
  onRespond: (id: string, action: 'accept' | 'decline' | 'block') => void;
  onCycleTier: (conn: ConnectionView) => void;
  onStartNeg: (conn: ConnectionView) => void;
  onRemoveConn: (id: string) => void;
}

function getInitials(name: string, handle: string): string {
  const src = (name || handle || 'V').trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return src.slice(0, 2).toUpperCase();
}

export const NetworkTabContent: React.FC<NetworkTabContentProps> = ({
  searchQuery,
  onChangeSearchQuery,
  onSearch,
  searchResult,
  searchEmpty,
  onRequestConnect,
  pendingIncoming,
  pendingOutgoing,
  acceptedConns,
  onRespond,
  onCycleTier,
  onStartNeg,
  onRemoveConn,
}) => {
  const { colors } = useTheme();
  const avatarPalette = [
    { bg: colors.blueBg, fg: colors.blue },
    { bg: colors.tealBg, fg: colors.teal },
    { bg: colors.purpleBg, fg: colors.purple },
    { bg: colors.greenBg, fg: colors.acc },
    { bg: colors.orangeBg, fg: colors.orange },
  ];
  const pickAvatar = (key: string) => {
    let sum = 0;
    for (let i = 0; i < key.length; i++) sum += key.charCodeAt(i);
    return avatarPalette[sum % avatarPalette.length];
  };
  const tierColors = (tier: ConnectionTier) => {
    if (tier === 'work') return { bg: colors.blueBg, fg: colors.blue };
    if (tier === 'inner_circle') return { bg: colors.purpleBg, fg: colors.purple };
    return { bg: colors.greenBg, fg: colors.acc };
  };

  return (
    <>
      <View style={styles.sectionHeader}>
        <Text style={[styles.sectionTitle, { color: colors.muted }]}>Buscar por @handle</Text>
      </View>
      <View style={styles.searchRow}>
        <TextInput
          value={searchQuery}
          onChangeText={onChangeSearchQuery}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="@usuario"
          placeholderTextColor={colors.muted}
          onSubmitEditing={onSearch}
          style={[styles.searchInput, { color: colors.ink, backgroundColor: colors.bg }]}
        />
        <TouchableOpacity
          onPress={onSearch}
          activeOpacity={0.85}
          style={[styles.searchBtn, { backgroundColor: colors.blue }]}
        >
          <Text style={[styles.btnPrimaryText, { color: '#FFFFFF' }]}>Buscar</Text>
        </TouchableOpacity>
      </View>

      {searchEmpty && (
        <VitoGlassSurface variant="card" borderRadius={20} style={[styles.emptyCard, { backgroundColor: colors.bg }]}>
          <View style={[styles.iconTile, { backgroundColor: colors.surf }]}>
            <ProtoUiIcon name="search" size={18} color={colors.muted} />
          </View>
          <Text style={[styles.emptyTitle, { color: colors.ink }]}>Ninguém encontrado</Text>
          <Text style={[styles.emptySub, { color: colors.muted }]}>
            Confira o @handle ou peça o link direto (a busca global pode estar desativada).
          </Text>
        </VitoGlassSurface>
      )}
      {searchResult && (() => {
        const av = pickAvatar(searchResult.handle);
        return (
          <VitoGlassSurface variant="card" borderRadius={22} style={[styles.card, { backgroundColor: colors.bg }]}>
            <View style={styles.cardRow}>
              <View style={[styles.avatarCircle, { backgroundColor: av.bg }]}>
                <Text style={[styles.avatarText, { color: av.fg }]}>
                  {getInitials(searchResult.display_name, searchResult.handle)}
                </Text>
              </View>
              <View style={styles.cardInfo}>
                <Text style={[styles.cardTitle, { color: colors.ink }]}>{searchResult.display_name}</Text>
                <Text style={[styles.cardSub, { color: colors.muted }]}>@{searchResult.handle}</Text>
              </View>
            </View>
            <View style={styles.rowBtns}>
              <TouchableOpacity
                onPress={() => onRequestConnect(searchResult.handle)}
                activeOpacity={0.85}
                style={[styles.btnPrimary, { backgroundColor: colors.blue }]}
              >
                <Text style={[styles.btnPrimaryText, { color: '#FFFFFF' }]}>Conectar</Text>
              </TouchableOpacity>
            </View>
          </VitoGlassSurface>
        );
      })()}

      {pendingIncoming.length > 0 && (
        <>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.muted }]}>
              Convites pendentes ({pendingIncoming.length})
            </Text>
          </View>
          {pendingIncoming.map((c) => {
            const av = pickAvatar(c.peer_handle || c.peer_name);
            return (
              <VitoGlassSurface key={c.id} variant="card" borderRadius={22} style={[styles.card, { backgroundColor: colors.bg }]}>
                <View style={styles.cardRow}>
                  <View style={[styles.avatarCircle, { backgroundColor: av.bg }]}>
                    <Text style={[styles.avatarText, { color: av.fg }]}>
                      {getInitials(c.peer_name, c.peer_handle)}
                    </Text>
                  </View>
                  <View style={styles.cardInfo}>
                    <Text style={[styles.cardTitle, { color: colors.ink }]}>{c.peer_name || `@${c.peer_handle}`}</Text>
                    <Text style={[styles.cardSub, { color: colors.muted }]}>@{c.peer_handle}</Text>
                  </View>
                  <View style={[styles.actionChip, { backgroundColor: colors.orangeBg }]}>
                    <Text style={[styles.actionChipText, { color: colors.orange }]}>Novo</Text>
                  </View>
                </View>
                <View style={styles.rowBtns}>
                  <TouchableOpacity onPress={() => onRespond(c.id, 'accept')} activeOpacity={0.85} style={[styles.btnPrimary, { backgroundColor: colors.acc }]}>
                    <Text style={[styles.btnPrimaryText, { color: '#FFFFFF' }]}>Aceitar</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => onRespond(c.id, 'decline')} activeOpacity={0.8} style={[styles.btnGhost, { backgroundColor: colors.surf }]}>
                    <Text style={[styles.btnGhostText, { color: colors.ink }]}>Recusar</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => onRespond(c.id, 'block')} activeOpacity={0.8} style={[styles.btnGhost, { backgroundColor: colors.redBg }]}>
                    <Text style={[styles.btnGhostText, { color: colors.red }]}>Bloquear</Text>
                  </TouchableOpacity>
                </View>
              </VitoGlassSurface>
            );
          })}
        </>
      )}

      {pendingOutgoing.length > 0 && (
        <>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.muted }]}>
              Convites enviados ({pendingOutgoing.length})
            </Text>
          </View>
          {pendingOutgoing.map((c) => {
            const av = pickAvatar(c.peer_handle || c.peer_name);
            return (
              <VitoGlassSurface key={c.id} variant="card" borderRadius={22} style={[styles.card, { backgroundColor: colors.bg }]}>
                <View style={styles.cardRow}>
                  <View style={[styles.avatarCircle, { backgroundColor: av.bg }]}>
                    <Text style={[styles.avatarText, { color: av.fg }]}>
                      {getInitials(c.peer_name, c.peer_handle)}
                    </Text>
                  </View>
                  <View style={styles.cardInfo}>
                    <Text style={[styles.cardTitle, { color: colors.ink }]}>{c.peer_name || `@${c.peer_handle}`}</Text>
                    <Text style={[styles.cardSub, { color: colors.muted }]}>@{c.peer_handle} · Aguardando aceite</Text>
                  </View>
                  <TouchableOpacity onPress={() => onRemoveConn(c.id)} style={[styles.actionChip, { backgroundColor: colors.redBg }]}>
                    <Text style={[styles.actionChipText, { color: colors.red }]}>Cancelar</Text>
                  </TouchableOpacity>
                </View>
              </VitoGlassSurface>
            );
          })}
        </>
      )}

      <View style={styles.sectionHeader}>
        <Text style={[styles.sectionTitle, { color: colors.muted }]}>
          Conexões ({acceptedConns.length})
        </Text>
      </View>
      {acceptedConns.length === 0 ? (
        <VitoGlassSurface variant="card" borderRadius={22} style={[styles.emptyCard, { backgroundColor: colors.bg }]}>
          <View style={[styles.iconTile, { backgroundColor: colors.greenBg }]}>
            <ProtoUiIcon name="groups" size={20} color={colors.acc} />
          </View>
          <Text style={[styles.emptyTitle, { color: colors.ink }]}>Sua Rede Vito está começando</Text>
          <Text style={[styles.emptySub, { color: colors.muted }]}>
            Busque um amigo pelo @handle acima ou compartilhe o seu link em Meu link.
          </Text>
        </VitoGlassSurface>
      ) : (
        acceptedConns.map((c) => {
          const av = pickAvatar(c.peer_handle || c.peer_name);
          const tc = tierColors(c.my_tier);
          return (
            <VitoGlassSurface key={c.id} variant="card" borderRadius={22} style={[styles.card, { backgroundColor: colors.bg }]}>
              <View style={styles.cardRow}>
                <View style={[styles.avatarCircle, { backgroundColor: av.bg }]}>
                  <Text style={[styles.avatarText, { color: av.fg }]}>
                    {getInitials(c.peer_name, c.peer_handle)}
                  </Text>
                </View>
                <View style={styles.cardInfo}>
                  <Text style={[styles.cardTitle, { color: colors.ink }]}>{c.peer_name || `@${c.peer_handle}`}</Text>
                  <Text style={[styles.cardSub, { color: colors.muted }]}>@{c.peer_handle}</Text>
                </View>
                <TouchableOpacity onPress={() => onCycleTier(c)} style={[styles.tierPill, { backgroundColor: tc.bg }]}>
                  <Text style={[styles.tierText, { color: tc.fg }]}>{TIER_LABELS[c.my_tier]}</Text>
                </TouchableOpacity>
              </View>
              <View style={styles.rowBtns}>
                <TouchableOpacity
                  onPress={() => onStartNeg(c)}
                  activeOpacity={0.85}
                  style={[styles.btnPrimary, { backgroundColor: colors.blueBg }]}
                >
                  <Text style={[styles.btnPrimaryText, { color: colors.blue }]}>Marcar encontro</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => onRemoveConn(c.id)}
                  activeOpacity={0.8}
                  style={[styles.btnGhost, { backgroundColor: colors.redBg }]}
                >
                  <Text style={[styles.btnGhostText, { color: colors.red }]}>Remover</Text>
                </TouchableOpacity>
              </View>
            </VitoGlassSurface>
          );
        })
      )}
    </>
  );
};
