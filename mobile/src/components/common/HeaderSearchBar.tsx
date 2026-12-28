import React from 'react';
import { TextInput, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../icons/ProtoUiIcons';
import { tokens } from '../../theme/tokens';
import { getFloatingSurfaceShadow } from '../../theme/surfaces';
import { useTheme } from '../../context/ThemeContext';
import { headerStyles as styles } from './Header.styles';

interface HeaderSearchBarProps {
  query: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  onPressFilter?: () => void;
  hasActiveFilters?: boolean;
}

export const HeaderSearchBar: React.FC<HeaderSearchBarProps> = ({
  query,
  onChangeText,
  placeholder,
  onPressFilter,
  hasActiveFilters = false,
}) => {
  const { colors, isDark } = useTheme();
  return (
    <View style={styles.searchSection}>
      <View
        style={[
          styles.searchBar,
          getFloatingSurfaceShadow(isDark),
          {
            backgroundColor: colors.bg,
            borderColor: colors.hairline,
          },
        ]}
      >
        <ProtoUiIcon name="search" size={20} color={colors.muted} />
        <TextInput
          style={[styles.searchInput, { color: colors.ink }]}
          value={query}
          onChangeText={onChangeText}
          placeholder={placeholder ?? 'Pesquisar...'}
          placeholderTextColor={colors.muted}
          returnKeyType="search"
          accessibilityLabel={placeholder ?? 'Pesquisar'}
          autoFocus
        />
        {query.length > 0 && (
          <TouchableOpacity
            onPress={() => onChangeText('')}
            hitSlop={tokens.hitSlop.sm}
            accessibilityLabel="Limpar busca"
            accessibilityRole="button"
          >
            <ProtoUiIcon name="close" size={18} color={colors.muted} />
          </TouchableOpacity>
        )}
        {onPressFilter && (
          <TouchableOpacity
            onPress={onPressFilter}
            style={[
              styles.filterTuneBtn,
              hasActiveFilters && { backgroundColor: colors.ink },
            ]}
            hitSlop={tokens.hitSlop.sm}
            accessibilityLabel="Filtros avançados"
            accessibilityRole="button"
          >
            <ProtoUiIcon
              name="tune"
              size={18}
              color={hasActiveFilters ? colors.bg : colors.ink}
            />
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
};
