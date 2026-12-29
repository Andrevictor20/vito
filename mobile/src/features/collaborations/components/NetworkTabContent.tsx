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
  myHandle?: string;
  onRespond: (id: string, action: 'accept' | 'decline' | 'block') => void;
  onOpenConnectionSheet: (conn: ConnectionView) => void;
  onRemoveConn: (id: string) => void;
  onInviteGuest: (guest: RecentGuest) => void;
  onOpenMyLink: () => void;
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
  myHandle,
  onRespond,
  onOpenConnectionSheet,
  onRemoveConn,
  onInviteGuest,
  onOpenMyLink,
}) => {
  const { colors } = useTheme();
  const avatarPalette = [colors.blue, colors.purple, colors.acc, colors.orange, colors.ink];
  const tierColors = (tier: ConnectionTier) => {
    if (tier === 'work') return { bg: colors.surfaceContainerHigh, fg: colors.muted };
    if (tier === 'inner_circle') return { bg: colors.purpleBg, fg: colors.purple };
    return { bg: colors.surfaceContainerHigh, fg: colors.ink };
  };
  const displayHandle = (myHandle || 'voce').replace(/^@/, '');

  return (
    <>
      <View style={[styles.searchPill, { backgroundColor: colors.surfaceContainerHigh }]}>
        <ProtoUiIcon name="search" size={18} color={colors.muted} />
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
            style={[styles.searchGoBtn, { backgroundColor: colors.primary }]}
          >
            <Text style={[styles.searchGoText, { color: colors.onPrimary }]}>Buscar</Text>
          </TouchableOpacity>
        )}
      </View>

      {searchEmpty && (
        <View style={styles.emptyCard}>
          <View style={styles.iconTile}>
            <ProtoUiIcon name="search" size={20} color={colors.muted} />
          </View>
          <Text style={[styles.emptyTitle, { color: colors.ink }]}>Ninguém com esse @handle</Text>
          <Text style={[styles.emptySub, { color: colors.muted }]}>
            Confira a escrita ou compartilhe seu link para a pessoa te encontrar.
          </Text>
        </View>
      )}

      {searchResult && (
        <View style={styles.flatRow}>
          <View style={styles.cardRow}>
            <View
              style={[
                styles.avatarCircle,
                {
                  backgroundColor: getAvatarColor(searchResult.display_name || searchResult.handle, avatarPalette),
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
              style={[styles.actionChip, { backgroundColor: colors.primary }]}
            >
              <Text style={[styles.actionChipText, { color: colors.onPrimary }]}>Adicionar</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {pendingIncoming.length > 0 && (
        <>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionTitleRow}>
              <Text style={[styles.sectionTitle, { color: colors.muted }]}>Pedidos recebidos</Text>
              <View style={[styles.countPill, { backgroundColor: colors.surfaceContainerHigh }]}>
                <Text style={[styles.countPillText, { color: colors.ink }]}>
                  {pendingIncoming.length}
                </Text>
              </View>
            </View>
          </View>
          {pendingIncoming.map((c, idx) => (
            <View
              key={c.id}
              style={[
                styles.flatRow,
                idx > 0 && [styles.stackDivider, { borderTopColor: colors.hairline }],
              ]}
            >
              <View style={styles.cardRow}>
                <View style={[styles.avatarCircle, { backgroundColor: colors.primary }]}>
                  <Text style={[styles.avatarText, { color: colors.onPrimary }]}>
                    {getInitials(c.peer_name, c.peer_handle)}
                  </Text>
                </View>
                <View style={styles.cardInfo}>
                  <Text style={[styles.cardTitle, { color: colors.ink }]}>
                    {c.peer_name || `@${c.peer_handle}`}
                  </Text>
                  <Text style={[styles.cardSub, { color: colors.muted }]}>@{c.peer_handle}</Text>
                </View>
                <TouchableOpacity
                  onPress={() => onRespond(c.id, 'decline')}
                  style={[styles.actionChip, { backgroundColor: colors.surfaceContainer }]}
                >
                  <Text style={[styles.actionChipText, { color: colors.ink }]}>Recusar</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => onRespond(c.id, 'accept')}
                  style={[styles.actionChip, { backgroundColor: colors.primary }]}
                >
                  <Text style={[styles.actionChipText, { color: colors.onPrimary }]}>Aceitar</Text>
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
              Pedidos enviados ({pendingOutgoing.length})
            </Text>
          </View>
          {pendingOutgoing.map((c, idx) => (
            <View
              key={c.id}
              style={[
                styles.flatRow,
                idx > 0 && [styles.stackDivider, { borderTopColor: colors.hairline }],
              ]}
            >
              <View style={styles.cardRow}>
                <View style={[styles.avatarCircle, { backgroundColor: colors.surfaceContainerHigh }]}>
                  <Text style={[styles.avatarText, { color: colors.ink }]}>
                    {getInitials(c.peer_name, c.peer_handle)}
                  </Text>
                </View>
                <View style={styles.cardInfo}>
                  <Text style={[styles.cardTitle, { color: colors.ink }]}>
                    {c.peer_name || `@${c.peer_handle}`}
                  </Text>
                  <Text style={[styles.cardSub, { color: colors.muted }]}>
                    @{c.peer_handle} · Pedido enviado
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => onRemoveConn(c.id)}
                  style={[styles.tierPill, { backgroundColor: colors.surfaceContainerHigh }]}
                >
                  <Text style={[styles.tierText, { color: colors.muted }]}>Cancelar</Text>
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
            Busque um amigo pelo @handle acima ou compartilhe seu link abaixo.
          </Text>
        </View>
      ) : (
        acceptedConns.map((c, idx) => {
          const tc = tierColors(c.my_tier);
          return (
            <TouchableOpacity
              key={c.id}
              activeOpacity={0.82}
              onPress={() => onOpenConnectionSheet(c)}
              style={[
                styles.flatRow,
                idx > 0 && [styles.stackDivider, { borderTopColor: colors.hairline }],
              ]}
            >
              <View style={styles.cardRow}>
                <View style={[styles.avatarCircle, { backgroundColor: colors.primary }]}>
                  <Text style={[styles.avatarText, { color: colors.onPrimary }]}>
                    {getInitials(c.peer_name, c.peer_handle)}
                  </Text>
                </View>
                <View style={styles.cardInfo}>
                  <Text style={[styles.cardTitle, { color: colors.ink }]} numberOfLines={1}>
                    {c.peer_name || `@${c.peer_handle}`}
                  </Text>
                  <Text style={[styles.cardSub, { color: colors.muted }]} numberOfLines={1}>
                    @{c.peer_handle}
                  </Text>
                </View>
                <View style={[styles.tierPill, { backgroundColor: tc.bg }]}>
                  <Text style={[styles.tierText, { color: tc.fg }]}>{TIER_LABELS[c.my_tier]}</Text>
                </View>
                <TouchableOpacity
                  onPress={() => onOpenConnectionSheet(c)}
                  style={styles.iconActionFlat}
                  accessibilityLabel={`Opções de ${c.peer_name || c.peer_handle}`}
                >
                  <ProtoUiIcon name="more-horiz" size={18} color={colors.muted} />
                </TouchableOpacity>
              </View>
            </TouchableOpacity>
          );
        })
      )}

      {recentGuests.length > 0 && (
        <>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.muted }]}>Pessoas recentes</Text>
          </View>
          {recentGuests.map((guest, idx) => (
            <View
              key={guest.id}
              style={[
                styles.flatRow,
                idx > 0 && [styles.stackDivider, { borderTopColor: colors.hairline }],
              ]}
            >
              <View style={styles.cardRow}>
                <View style={[styles.avatarCircle, { backgroundColor: colors.surfaceContainerHigh }]}>
                  <Text style={[styles.avatarText, { color: colors.ink }]}>
                    {getInitials(guest.name, guest.name)}
                  </Text>
                </View>
                <View style={styles.cardInfo}>
                  <Text style={[styles.cardTitle, { color: colors.ink }]} numberOfLines={1}>
                    {guest.name}
                  </Text>
                  <Text style={[styles.cardSub, { color: colors.muted }]} numberOfLines={1}>
                    via {guest.spaceTitle}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => onInviteGuest(guest)}
                  style={[styles.actionChip, { backgroundColor: colors.primary }]}
                >
                  <Text style={[styles.actionChipText, { color: colors.onPrimary }]}>Adicionar</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </>
      )}

      <View style={styles.sectionHeader}>
        <Text style={[styles.sectionTitle, { color: colors.muted }]}>Seu link</Text>
      </View>
      <TouchableOpacity
        activeOpacity={0.8}
        onPress={onOpenMyLink}
        style={styles.seuLinkRow}
      >
        <View style={[styles.seuLinkTile, { backgroundColor: colors.surfaceContainer }]}>
          <ProtoUiIcon name="link" size={18} color={colors.muted} />
        </View>
        <View style={styles.cardInfo}>
          <Text style={[styles.cardTitle, { color: colors.ink }]}>@{displayHandle}</Text>
          <Text style={[styles.cardSub, { color: colors.muted }]}>
            Quem pode negociar com o seu Vito
          </Text>
        </View>
        <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
      </TouchableOpacity>
    </>
  );
};
