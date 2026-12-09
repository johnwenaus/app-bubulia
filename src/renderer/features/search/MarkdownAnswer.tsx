import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

const isMarkdownTable = (content: string): boolean => {
  const rows = content.trim().split(/\r?\n/);
  const isPipedRow = (row: string): boolean => /^\s*\|.*\|\s*$/.test(row);
  const isSeparator = (row: string): boolean =>
    /^\s*\|(?:\s*:?-{3,}:?\s*\|)+\s*$/.test(row);

  return (
    rows.length >= 3 &&
    isPipedRow(rows[0] ?? '') &&
    isSeparator(rows[1] ?? '') &&
    rows.slice(2).every(isPipedRow)
  );
};

const renderableMarkdown = (content: string): string =>
  content.replace(
    /(^|\n)```[^\n]*\n([\s\S]*?)\n```(?=\n|$)/g,
    (fence, prefix: string, block: string) =>
      isMarkdownTable(block) ? `${prefix}${block}` : fence,
  );

interface MarkdownAnswerProps {
  content: string;
}

export function MarkdownAnswer({ content }: MarkdownAnswerProps) {
  return (
    <div className="message-answer-content">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>
        {renderableMarkdown(content)}
      </ReactMarkdown>
    </div>
  );
}
