import React from 'react';
import { StyleSheet, View, Text, ScrollView, Linking } from 'react-native';
import { CodeBlockCard } from './CodeBlockCard';
import {
  isTableSeparatorRow,
  parseMarkdownTableRow,
  parseMarkdownBlocks,
} from './markdownBlockParser';

export { isTableSeparatorRow, parseMarkdownTableRow };

const renderInlineFormatted = (
  raw: string,
  textColor: string,
  isDark: boolean,
  inheritedStyle?: { fontWeight?: '700'; fontStyle?: 'italic' }
): React.ReactNode => {
  if (!raw) return null;

  const unescaped = raw.replace(/\\\|/g, '|');
  // Captura **bold**, `code`, [label](url) e *itálico*
  const tokenRegex = /(\*\*[^*]+?\*\*|`[^`]+?`|\[[^\]]+?\]\([^)]+?\)|\*[^*\n]+?\*)/g;
  const parts = unescaped.split(tokenRegex);

  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      return (
        <Text key={idx} style={[inheritedStyle, { fontWeight: '700', color: textColor }]}>
          {renderInlineFormatted(part.slice(2, -2), textColor, isDark, {
            ...inheritedStyle,
            fontWeight: '700',
          })}
        </Text>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      const inner = part.slice(1, -1);
      // E-mails e URLs curtas envolvidos em crases pela LLM ficam mais limpos sem chip escuro pesado
      const isEmailLike = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inner.trim());
      if (isEmailLike) {
        return (
          <Text key={idx} style={[inheritedStyle, { color: textColor, fontWeight: inheritedStyle?.fontWeight || '500' }]}>
            {inner}
          </Text>
        );
      }
      return (
        <Text
          key={idx}
          style={[
            styles.inlineCode,
            inheritedStyle,
            {
              backgroundColor: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.06)',
              color: textColor,
            },
          ]}
        >
          {inner}
        </Text>
      );
    }
    const linkMatch = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (linkMatch) {
      const [, label, url] = linkMatch;
      return (
        <Text
          key={idx}
          style={[styles.inlineLink, inheritedStyle, { color: textColor }]}
          onPress={() => {
            if (/^https?:\/\//i.test(url)) {
              Linking.openURL(url).catch(() => {});
            }
          }}
        >
          {label}
        </Text>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length >= 3) {
      return (
        <Text key={idx} style={[inheritedStyle, { fontStyle: 'italic', color: textColor }]}>
          {renderInlineFormatted(part.slice(1, -1), textColor, isDark, {
            ...inheritedStyle,
            fontStyle: 'italic',
          })}
        </Text>
      );
    }
    return (
      <Text key={idx} style={[inheritedStyle, { color: textColor }]}>
        {part}
      </Text>
    );
  });
};

export interface FormattedChatMessageTextProps {
  text: string;
  isUser: boolean;
  style?: any;
  textColor: string;
  isDark?: boolean;
}

export const FormattedChatMessageText: React.FC<FormattedChatMessageTextProps> = React.memo(({
  text,
  isUser,
  style,
  textColor,
  isDark = false,
}) => {
  const renderedElements = React.useMemo(() => {
    if (!text || isUser) return null;

    const borderColor = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.10)';
    const headerBg = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)';
    const zebraBg = isDark ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.02)';

    return parseMarkdownBlocks(text).map((block) => {
      switch (block.type) {
        case 'code':
          return (
            <CodeBlockCard
              key={block.key}
              code={block.code}
              language={block.language}
              isDark={isDark}
              textColor={textColor}
            />
          );
        case 'hr':
          return block.variant === 'dash' ? (
            <View
              key={block.key}
              style={{
                height: StyleSheet.hairlineWidth,
                backgroundColor: borderColor,
                marginVertical: 10,
              }}
            />
          ) : (
            <View key={block.key} style={[styles.hrLine, { backgroundColor: borderColor }]} />
          );
        case 'quote':
          return (
            <View
              key={block.key}
              style={{
                borderLeftWidth: 3,
                borderLeftColor: isDark ? 'rgba(255,255,255,0.22)' : 'rgba(17,17,17,0.18)',
                backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.03)',
                paddingHorizontal: 12,
                paddingVertical: 6,
                marginVertical: 4,
                borderRadius: 6,
              }}
            >
              <Text style={[style, { color: textColor, fontStyle: 'italic' }]}>
                {renderInlineFormatted(block.text, textColor, isDark)}
              </Text>
            </View>
          );
        case 'table': {
          const colCount = block.headers.length;
          return (
            <ScrollView
              key={block.key}
              horizontal
              showsHorizontalScrollIndicator
              style={styles.tableScroll}
              contentContainerStyle={styles.tableScrollContent}
            >
              <View style={[styles.tableBox, { borderColor }]}>
                <View style={[styles.tableRow, { backgroundColor: headerBg, borderBottomColor: borderColor }]}>
                  {block.headers.map((header, cIdx) => (
                    <View
                      key={`th-${cIdx}`}
                      style={[
                        styles.tableCell,
                        { width: block.colWidths[cIdx] },
                        cIdx < colCount - 1 && { borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: borderColor },
                      ]}
                    >
                      <Text style={[styles.tableHeaderText, { color: textColor }]}>
                        {renderInlineFormatted(header, textColor, isDark)}
                      </Text>
                    </View>
                  ))}
                </View>
                {block.rows.map((row, rIdx) => (
                  <View
                    key={`tr-${rIdx}`}
                    style={[
                      styles.tableRow,
                      rIdx % 2 === 1 && { backgroundColor: zebraBg },
                      rIdx === block.rows.length - 1 ? styles.tableRowLast : { borderBottomColor: borderColor },
                    ]}
                  >
                    {block.headers.map((_, cIdx) => (
                      <View
                        key={`td-${rIdx}-${cIdx}`}
                        style={[
                          styles.tableCell,
                          { width: block.colWidths[cIdx] },
                          cIdx < colCount - 1 && { borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: borderColor },
                        ]}
                      >
                        <Text style={[styles.tableCellText, { color: textColor }]}>
                          {renderInlineFormatted(row[cIdx] || '', textColor, isDark)}
                        </Text>
                      </View>
                    ))}
                  </View>
                ))}
              </View>
            </ScrollView>
          );
        }
        case 'space':
          return <View key={block.key} style={styles.paragraphSpacer} />;
        case 'header':
          return (
            <Text key={block.key} style={[style, styles.headerLine, { color: textColor }]}>
              {renderInlineFormatted(block.text, textColor, isDark)}
            </Text>
          );
        case 'bullet':
          return (
            <View
              key={block.key}
              style={[styles.bulletRow, block.indentLevel > 0 && { paddingLeft: 2 + block.indentLevel * 16 }]}
            >
              <Text style={[styles.bulletSymbol, { color: textColor }]}>
                {block.indentLevel > 0 ? '◦' : '•'}
              </Text>
              <Text style={[style, styles.bulletContent, { color: textColor }]}>
                {renderInlineFormatted(block.text, textColor, isDark)}
              </Text>
            </View>
          );
        case 'numbered':
          return (
            <View key={block.key} style={styles.bulletRow}>
              <Text style={[styles.numberedSymbol, { color: textColor }]}>{block.number}.</Text>
              <Text style={[style, styles.bulletContent, { color: textColor }]}>
                {renderInlineFormatted(block.text, textColor, isDark)}
              </Text>
            </View>
          );
        case 'normal':
          return (
            <Text key={block.key} style={[style, styles.normalLine, { color: textColor }]}>
              {renderInlineFormatted(block.text, textColor, isDark)}
            </Text>
          );
      }
    });
  }, [text, isUser, textColor, isDark, style]);

  if (!text) return null;

  if (isUser) {
    return <Text style={[style, { color: textColor }]}>{text}</Text>;
  }

  return <View style={styles.formattedContainer}>{renderedElements}</View>;
});

const styles = StyleSheet.create({
  formattedContainer: {
    gap: 3,
    width: '100%',
  },
  paragraphSpacer: {
    height: 10,
  },
  hrLine: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 8,
    width: '100%',
  },
  headerLine: {
    fontWeight: '700',
    fontFamily: 'Inter_700Bold', fontSize: 17,
    lineHeight: 26,
    marginTop: 8,
    marginBottom: 4,
    letterSpacing: -0.2,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingLeft: 2,
    marginVertical: 2,
  },
  bulletSymbol: {
    fontFamily: 'Inter_700Bold', fontSize: 16,
    lineHeight: 25,
    marginRight: 8,
    fontWeight: '700',
  },
  numberedSymbol: {
    fontFamily: 'Inter_600SemiBold', fontSize: 15,
    lineHeight: 25,
    marginRight: 6,
    fontWeight: '600',
  },
  bulletContent: {
    flex: 1,
    lineHeight: 25,
    fontFamily: 'Inter_400Regular', fontSize: 16,
  },
  normalLine: {
    lineHeight: 25,
    fontFamily: 'Inter_400Regular', fontSize: 16,
  },
  inlineCode: {
    fontFamily: 'monospace',
    fontSize: 14,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  inlineLink: {
    textDecorationLine: 'underline',
    fontWeight: '500',
  },
  codeBlock: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    marginVertical: 6,
  },
  codeBlockText: {
    fontFamily: 'monospace',
    fontSize: 13.5,
    lineHeight: 20,
  },
  tableScroll: {
    marginVertical: 8,
    width: '100%',
  },
  tableScrollContent: {
    paddingRight: 8,
  },
  tableBox: {
    borderWidth: 1,
    borderRadius: 12,
    overflow: 'hidden',
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tableRowLast: {
    borderBottomWidth: 0,
  },
  tableCell: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    justifyContent: 'center',
  },
  tableHeaderText: {
    fontFamily: 'Inter_700Bold', fontSize: 13,
    fontWeight: '700',
    lineHeight: 18,
  },
  tableCellText: {
    fontFamily: 'Inter_400Regular', fontSize: 13.5,
    lineHeight: 19,
    fontVariant: ['tabular-nums'],
  },
});
