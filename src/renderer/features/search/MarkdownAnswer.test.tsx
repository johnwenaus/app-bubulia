import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { getDemoAnswer } from '../../demo/demo-fixtures';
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

  it('renders a Markdown table even when it is wrapped in a code fence', () => {
    const markup = renderToStaticMarkup(
      <MarkdownAnswer
        content={
          '```text\n| Day | Count |\n| --- | ---: |\n| Saturday | 2 |\n```'
        }
      />,
    );

    expect(markup).toContain('<table>');
    expect(markup).toContain('<th>Day</th>');
    expect(markup).toContain('<td>Saturday</td>');
    expect(markup).not.toContain('<pre>');
  });

  it('renders the IXL demo response as a two-column table', () => {
    const markup = renderToStaticMarkup(
      <MarkdownAnswer
        content={getDemoAnswer('Count Margaret’s IXL units').answer}
      />,
    );

    expect(markup).toContain('<table>');
    expect(markup).toContain('>Day</th>');
    expect(markup).toContain('>Count</th>');
    expect(markup).toContain('>05 Dec 2026 (Sat)</td>');
    expect(markup).toContain('>11</td>');
    expect(markup).not.toContain('<pre>');
  });

  it('does not render raw HTML from an answer', () => {
    const markup = renderToStaticMarkup(
      <MarkdownAnswer content="<script>alert(1)</script>" />,
    );

    expect(markup).not.toContain('<script>');
  });
});
