import React from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import {
  ConnectionTier,
  ConnectionView,
  PublicProfile,
  TIER_LABELS,
} from '../services/collaborationsApi';
import { styles } from './CollaborationsModal.styles';

export interface RecentGuest {
  id: string;
  name: string;
  spaceTitle: string;
}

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
  recentGuests: RecentGuest[];
  onRespond: (id: string, action: 'accept' | 'decline' | 'block') => void;
  onOpenConnectionSheet: (conn: ConnectionView) => void;
  onRemoveConn: (id: string) => void;
  onInviteGuest: (guest: RecentGuest) => void;
}

function getInitials(name: string, handle: string): string {
  const src = (name || handle || 'V').trim();
  const parts = src
    .split(/\s+/)
    .map((p) => p.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ]/g, ''))
    .filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return 'V';
}

function getAvatarColor(name: string, palette: string[]): string {
  const code = (name || 'V').trim().toUpperCase().charCodeAt(0) || 0;
  return palette[code % palette.length];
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
  recentGuests,
  onRespond,
  onOpenConnectionSheet,
  onRemoveConn,
  onInviteGuest,
}) => {
  const { colors } = useTheme();
  const avatarPalette = [colors.blue, colors.purple, colors.acc, colors.orange, colors.ink];
  const tierColors = (tier: ConnectionTier) => {
    if (tier === 'work') return { bg: colors.blueBg, fg: colors.blue };
    if (tier === 'inner_circle') return { bg: colors.purpleBg, fg: colors.purple };
    return { bg: colors.surf, fg: colors.ink };
  };

  return (
    <>
      <View style={[styles.searchBar, { borderBottomColor: colors.hairline }]}>
        <ProtoUiIcon name="search" size={17} color={colors.muted} />
        <TextInput
          value={searchQuery}
          onChangeText={onChangeSearchQuery}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="Buscar por @handle..."
          placeholderTextColor={colors.muted}
          onSubmitEditing={onSearch}
          returnKeyType="search"
          style={[styles.searchInput, { color: colors.ink }]}
        />
        {searchQuery.trim().length > 0 && (
          <TouchableOpacity
            onPress={onSearch}
            style={[styles.searchGoBtn, { backgroundColor: colors.ink }]}
          >
            <Text style={[styles.searchGoText, { color: colors.bg }]}>Buscar</Text>
          </TouchableOpacity>
        )}
      </View>

      {searchEmpty && (
        <View style={styles.emptyCard}>
          <View style={styles.iconTile}>
            <ProtoUiIcon name="search" size={20} color={colors.muted} />
          </View>
          <Text style={[styles.emptyTitle, { color: colors.ink }]}>Ninguém encontrado</Text>
          <Text style={[styles.emptySub, { color: colors.muted }]}>
            Confira o @handle ou peça o link direto da pessoa.
          </Text>
        </View>
      )}

      {searchResult && (
        <View style={styles.card}>
          <View style={styles.cardRow}>
            <View
              style={[
                styles.avatarCircle,
                {
                  backgroundColor: getAvatarColor(searchResult.display_name || searchResult.handle, avatarPalette),
                  borderWidth: 2,
                  borderColor: colors.bg,
                },
              ]}
            >
              <Text style={[styles.avatarText, { color: colors.bg }]}>
                {getInitials(searchResult.display_name, searchResult.handle)}
              </Text>
            </View>
            <View style={styles.cardInfo}>
              <Text style={[styles.cardTitle, { color: colors.ink }]}>{searchResult.display_name}</Text>
              <Text style={[styles.cardSub, { color: colors.muted }]}>@{searchResult.handle}</Text>
            </View>
            <TouchableOpacity
              onPress={() => onRequestConnect(searchResult.handle)}
              style={[styles.actionChip, { backgroundColor: colors.ink }]}
            >
              <Text style={[styles.actionChipText, { color: colors.bg }]}>Conectar</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {pendingIncoming.length > 0 && (
        <>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.muted }]}>
              Convites pendentes ({pendingIncoming.length})
            </Text>
          </View>
          {pendingIncoming.map((c) => (
            <View key={c.id} style={styles.card}>
              <View style={styles.cardRow}>
                <View
                  style={[
                    styles.avatarCircle,
                    {
                      backgroundColor: getAvatarColor(c.peer_name || c.peer_handle, avatarPalette),
                      borderWidth: 2,
                      borderColor: colors.bg,
                    },
                  ]}
                >
                  <Text style={[styles.avatarText, { color: colors.bg }]}>
                    {getInitials(c.peer_name, c.peer_handle)}
                  </Text>
                </View>
                <View style={styles.cardInfo}>
                  <Text style={[styles.cardTitle, { color: colors.ink }]}>
                    @{c.peer_handle} quer conectar
                  </Text>
                  {c.peer_name ? (
                    <Text style={[styles.cardSub, { color: colors.muted }]}>{c.peer_name}</Text>
                  ) : null}
                </View>
              </View>
              <View style={styles.rowBtns}>
                <TouchableOpacity
                  onPress={() => onRespond(c.id, 'accept')}
                  style={[styles.btnPrimary, { backgroundColor: colors.ink }]}
                >
                  <Text style={[styles.btnPrimaryText, { color: colors.bg }]}>Aceitar</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => onRespond(c.id, 'decline')}
                  style={[styles.btnGhost, { borderColor: colors.hairline }]}
                >
                  <Text style={[styles.btnGhostText, { color: colors.ink }]}>Recusar</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </>
      )}

      {pendingOutgoing.length > 0 && (
        <>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.muted }]}>
              Convites enviados ({pendingOutgoing.length})
            </Text>
          </View>
          {pendingOutgoing.map((c) => (
            <View key={c.id} style={styles.card}>
              <View style={styles.cardRow}>
                <View style={[styles.avatarCircle, { backgroundColor: colors.surf }]}>
                  <Text style={[styles.avatarText, { color: colors.ink }]}>
                    {getInitials(c.peer_name, c.peer_handle)}
                  </Text>
                </View>
                <View style={styles.cardInfo}>
                  <Text style={[styles.cardTitle, { color: colors.ink }]}>
                    {c.peer_name || `@${c.peer_handle}`}
                  </Text>
                  <Text style={[styles.cardSub, { color: colors.muted }]}>
                    @{c.peer_handle} · Aguardando aceite
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => onRemoveConn(c.id)}
                  style={[styles.actionChip, { borderColor: colors.hairline, borderWidth: StyleSheet.hairlineWidth }]}
                >
                  <Text style={[styles.actionChipText, { color: colors.muted }]}>Cancelar</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </>
      )}

      <View style={styles.sectionHeader}>
        <Text style={[styles.sectionTitle, { color: colors.muted }]}>
          Suas conexões ({acceptedConns.length})
        </Text>
      </View>

      {acceptedConns.length === 0 ? (
        <View style={styles.emptyCard}>
          <View style={styles.iconTile}>
            <ProtoUiIcon name="groups" size={20} color={colors.muted} />
          </View>
          <Text style={[styles.emptyTitle, { color: colors.ink }]}>Sua Rede Vito está começando</Text>
          <Text style={[styles.emptySub, { color: colors.muted }]}>
            Busque um amigo pelo @handle acima ou compartilhe o seu link em Meu link.
          </Text>
        </View>
      ) : (
        acceptedConns.map((c) => {
          const tc = tierColors(c.my_tier);
          return (
            <TouchableOpacity
              key={c.id}
              activeOpacity={0.85}
              onPress={() => onOpenConnectionSheet(c)}
              style={styles.card}
            >
              <View style={styles.cardRow}>
                <View
                  style={[
                    styles.avatarCircle,
                    {
                      backgroundColor: getAvatarColor(c.peer_name || c.peer_handle, avatarPalette),
                      borderWidth: 2,
                      borderColor: colors.bg,
                    },
                  ]}
                >
                  <Text style={[styles.avatarText, { color: colors.bg }]}>
                    {getInitials(c.peer_name, c.peer_handle)}
                  </Text>
                </View>
                <View style={styles.cardInfo}>
                  <Text style={[styles.cardTitle, { color: colors.ink }]}>
                    {c.peer_name || `@${c.peer_handle}`}
                  </Text>
                  <Text style={[styles.cardSub, { color: colors.muted }]}>@{c.peer_handle}</Text>
                </View>
                <View style={[styles.tierPill, { backgroundColor: tc.bg }]}>
                  <Text style={[styles.tierText, { color: tc.fg }]}>{TIER_LABELS[c.my_tier]}</Text>
                </View>
              </View>
            </TouchableOpacity>
          );
        })
      )}

      {recentGuests.length > 0 && (
        <>
          <View style={[styles.sectionHeader, { marginTop: 12 }]}>
            <Text style={[styles.sectionTitle, { color: colors.muted }]}>Convidados recentes</Text>
          </View>
          {recentGuests.map((guest) => (
            <View
              key={guest.id}
              style={styles.card}
            >
              <View style={styles.cardRow}>
                <View style={styles.cardInfo}>
                  <Text style={[styles.cardTitle, { color: colors.ink }]} numberOfLines={1}>
                    {guest.name} (via {guest.spaceTitle})
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => onInviteGuest(guest)}
                  style={[styles.actionChip, { borderColor: colors.hairline, borderWidth: StyleSheet.hairlineWidth }]}
                >
                  <Text style={[styles.actionChipText, { color: colors.ink }]}>Convidar</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </>
      )}
    </>
  );
};
