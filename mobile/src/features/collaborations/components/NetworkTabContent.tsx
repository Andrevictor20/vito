import React from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { PressableScale } from '../../../theme/vitoMotion';
import {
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

  return (
    <>
      <Text style={[styles.sectionTitle, { color: colors.muted, marginBottom: 8 }]}>Buscar por @handle</Text>
      <View style={styles.searchRow}>
        <TextInput
          value={searchQuery}
          onChangeText={onChangeSearchQuery}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="@usuario"
          placeholderTextColor={colors.muted}
          onSubmitEditing={onSearch}
          style={[styles.searchInput, { color: colors.ink, backgroundColor: colors.surface, borderColor: colors.line }]}
        />
        <PressableScale onPress={onSearch} style={[styles.searchBtn, { backgroundColor: colors.ink }]}>
          <Text style={[styles.btnPrimaryText, { color: colors.bg }]}>Buscar</Text>
        </PressableScale>
      </View>

      {searchEmpty && (
        <Text style={[styles.empty, { color: colors.muted }]}>Nenhum usuário encontrado com esse @handle.</Text>
      )}
      {searchResult && (
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }]}>
          <Text style={[styles.cardTitle, { color: colors.ink }]}>{searchResult.display_name}</Text>
          <Text style={[styles.cardSub, { color: colors.muted }]}>@{searchResult.handle}</Text>
          <PressableScale
            onPress={() => onRequestConnect(searchResult.handle)}
            style={[styles.btnPrimary, { backgroundColor: colors.ink, marginTop: 8 }]}
          >
            <Text style={[styles.btnPrimaryText, { color: colors.bg }]}>Conectar</Text>
          </PressableScale>
        </View>
      )}

      {pendingIncoming.length > 0 && (
        <>
          <Text style={[styles.sectionTitle, { color: colors.muted, marginTop: 16, marginBottom: 8 }]}>
            Convites pendentes
          </Text>
          {pendingIncoming.map((c) => (
            <View key={c.id} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }]}>
              <Text style={[styles.cardTitle, { color: colors.ink }]}>{c.peer_name || `@${c.peer_handle}`}</Text>
              <Text style={[styles.cardSub, { color: colors.muted }]}>@{c.peer_handle}</Text>
              <View style={styles.rowBtns}>
                <PressableScale onPress={() => onRespond(c.id, 'accept')} style={[styles.btnPrimary, { backgroundColor: colors.ink }]}>
                  <Text style={[styles.btnPrimaryText, { color: colors.bg }]}>Aceitar</Text>
                </PressableScale>
                <PressableScale onPress={() => onRespond(c.id, 'decline')} style={[styles.btnGhost, { borderColor: colors.line }]}>
                  <Text style={[styles.btnGhostText, { color: colors.muted }]}>Recusar</Text>
                </PressableScale>
                <PressableScale onPress={() => onRespond(c.id, 'block')} style={[styles.btnGhost, { borderColor: colors.line }]}>
                  <Text style={[styles.btnGhostText, { color: colors.muted }]}>Bloquear</Text>
                </PressableScale>
              </View>
            </View>
          ))}
        </>
      )}

      {pendingOutgoing.length > 0 && (
        <>
          <Text style={[styles.sectionTitle, { color: colors.muted, marginTop: 16, marginBottom: 8 }]}>
            Convites enviados ({pendingOutgoing.length})
          </Text>
          {pendingOutgoing.map((c) => (
            <View key={c.id} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }]}>
              <View style={styles.cardTopRow}>
                <View>
                  <Text style={[styles.cardTitle, { color: colors.ink }]}>{c.peer_name || `@${c.peer_handle}`}</Text>
                  <Text style={[styles.cardSub, { color: colors.muted }]}>@{c.peer_handle} · Aguardando aceite</Text>
                </View>
                <TouchableOpacity onPress={() => onRemoveConn(c.id)} style={[styles.btnGhost, { borderColor: colors.line }]}>
                  <Text style={[styles.btnGhostText, { color: colors.muted }]}>Cancelar</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </>
      )}

      <Text style={[styles.sectionTitle, { color: colors.muted, marginTop: 16, marginBottom: 8 }]}>
        Conexões ({acceptedConns.length})
      </Text>
      {acceptedConns.length === 0 ? (
        <Text style={[styles.empty, { color: colors.muted }]}>Você ainda não adicionou ninguém à sua Rede Vito.</Text>
      ) : (
        acceptedConns.map((c) => (
          <View key={c.id} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }]}>
            <View style={styles.cardTopRow}>
              <View>
                <Text style={[styles.cardTitle, { color: colors.ink }]}>{c.peer_name || `@${c.peer_handle}`}</Text>
                <Text style={[styles.cardSub, { color: colors.muted }]}>@{c.peer_handle}</Text>
              </View>
              <TouchableOpacity
                onPress={() => onCycleTier(c)}
                style={[styles.tierPill, { borderColor: colors.line, backgroundColor: colors.surface }]}
              >
                <Text style={[styles.tierText, { color: colors.ink }]}>{TIER_LABELS[c.my_tier]}</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.rowBtns}>
              <TouchableOpacity onPress={() => onStartNeg(c)} style={[styles.btnGhost, { borderColor: colors.line, flex: 1 }]}>
                <Text style={[styles.btnGhostText, { color: colors.ink }]}>Marcar encontro</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => onRemoveConn(c.id)} style={[styles.btnGhost, { borderColor: colors.line }]}>
                <Text style={[styles.btnGhostText, { color: colors.muted }]}>Remover</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))
      )}
    </>
  );
};
