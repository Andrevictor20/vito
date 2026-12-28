export const isTableSeparatorRow = (line: string): boolean => {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return false;
  const stripped = trimmed.replace(/^\|/, '').replace(/\|$/, '');
  const cells = stripped.split('|');
  return cells.length >= 2 && cells.every((c) => /^\s*:?-{2,}:?\s*$/.test(c));
};

export const parseMarkdownTableRow = (line: string): string[] => {
  const trimmed = line.trim();
  const placeholder = '\u0000PIPE\u0000';
  const protectedEscapes = trimmed.replace(/\\\|/g, placeholder);
  const withoutEdges = protectedEscapes.replace(/^\|/, '').replace(/\|$/, '');
  return withoutEdges.split('|').map((cell) => cell.replace(new RegExp(placeholder, 'g'), '|').trim());
};

export const isTableRowCandidate = (line: string): boolean => {
  const trimmed = line.trim();
  return trimmed.startsWith('|') && trimmed.endsWith('|') && trimmed.length >= 3;
};

export type MarkdownBlock =
  | { type: 'code'; key: string; code: string; language: string }
  | { type: 'hr'; key: string; variant: 'dash' | 'rule' }
  | { type: 'quote'; key: string; text: string }
  | { type: 'table'; key: string; headers: string[]; rows: string[][]; colWidths: number[] }
  | { type: 'space'; key: string }
  | { type: 'header'; key: string; text: string }
  | { type: 'bullet'; key: string; text: string; indentLevel: number }
  | { type: 'numbered'; key: string; number: string; text: string }
  | { type: 'normal'; key: string; text: string };

export function parseMarkdownBlocks(text: string): MarkdownBlock[] {
  const lines = text.split('\n');
  let insideCodeBlock = false;
  let codeBlockLang = '';
  let codeBlockBuffer: string[] = [];
  const blocks: MarkdownBlock[] = [];

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const line = lines[lineIdx];
    const trimmed = line.trim();

    if (trimmed.startsWith('```')) {
      if (insideCodeBlock) {
        blocks.push({
          type: 'code',
          key: `code-block-${lineIdx}`,
          code: codeBlockBuffer.join('\n'),
          language: codeBlockLang,
        });
        codeBlockBuffer = [];
        codeBlockLang = '';
        insideCodeBlock = false;
      } else {
        codeBlockLang = trimmed.slice(3).trim();
        insideCodeBlock = true;
      }
      continue;
    }

    if (insideCodeBlock) {
      codeBlockBuffer.push(line);
      continue;
    }

    if (/^---+$/.test(trimmed)) {
      blocks.push({ type: 'hr', key: `hr-${lineIdx}`, variant: 'dash' });
      continue;
    }

    if (trimmed.startsWith('> ')) {
      blocks.push({ type: 'quote', key: `quote-${lineIdx}`, text: trimmed.slice(2) });
      continue;
    }

    // Tabela Markdown (cabeçalho + separador |---| + linhas)
    if (
      isTableRowCandidate(trimmed) &&
      lineIdx + 1 < lines.length &&
      isTableSeparatorRow(lines[lineIdx + 1])
    ) {
      const headers = parseMarkdownTableRow(trimmed);
      const rows: string[][] = [];
      let cursor = lineIdx + 2;
      while (cursor < lines.length && isTableRowCandidate(lines[cursor])) {
        rows.push(parseMarkdownTableRow(lines[cursor]));
        cursor++;
      }
      lineIdx = cursor - 1;

      const colWidths = headers.map((h, colIdx) => {
        let maxLen = h.length;
        for (const r of rows) {
          const cellLen = (r[colIdx] || '').length;
          if (cellLen > maxLen) maxLen = cellLen;
        }
        return Math.min(220, Math.max(78, maxLen * 7.6 + 24));
      });

      blocks.push({ type: 'table', key: `table-${lineIdx}`, headers, rows, colWidths });
      continue;
    }

    if (!trimmed) {
      blocks.push({ type: 'space', key: `space-${lineIdx}` });
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr', key: `hr-${lineIdx}`, variant: 'rule' });
      continue;
    }

    if (/^#{1,4}\s+/.test(trimmed)) {
      blocks.push({
        type: 'header',
        key: `header-${lineIdx}`,
        text: trimmed.replace(/^#{1,4}\s+/, '').trim(),
      });
      continue;
    }

    if (/^[\*\-\+•]\s+/.test(trimmed)) {
      const leadingSpaces = (line.match(/^\s*/) || [''])[0].replace(/\t/g, '  ').length;
      const indentLevel = Math.min(3, Math.floor(leadingSpaces / 2));
      blocks.push({
        type: 'bullet',
        key: `bullet-${lineIdx}`,
        text: trimmed.replace(/^[\*\-\+•]\s+/, '').trim(),
        indentLevel,
      });
      continue;
    }

    const numberedMatch = trimmed.match(/^(\d+)[\.\)]\s+(.*)/);
    if (numberedMatch) {
      const [, number, content] = numberedMatch;
      blocks.push({ type: 'numbered', key: `num-${lineIdx}`, number, text: content });
      continue;
    }

    blocks.push({ type: 'normal', key: `normal-${lineIdx}`, text: line });
  }

  return blocks;
}
