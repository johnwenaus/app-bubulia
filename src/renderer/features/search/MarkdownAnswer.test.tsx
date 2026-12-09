import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MarkdownAnswer } from './MarkdownAnswer';

describe('MarkdownAnswer', () => {
  it('renders GitHub-flavored Markdown tables as HTML tables', () => {
    const markup = renderToStaticMarkup(
      <MarkdownAnswer
        content={'| Day | Units |\n| --- | ---: |\n| Monday | 2 |'}
      />,
    );

    expect(markup).toContain('<table>');
    expect(markup).toContain('<th>Day</th>');
    expect(markup).toContain('<td>Monday</td>');
  });

  it('does not render raw HTML from an answer', () => {
    const markup = renderToStaticMarkup(
      <MarkdownAnswer content="<script>alert(1)</script>" />,
    );

    expect(markup).not.toContain('<script>');
  });
});
