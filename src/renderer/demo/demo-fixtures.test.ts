import { describe, expect, it } from 'vitest';
import { getDemoAnswer } from './demo-fixtures';

describe('getDemoAnswer', () => {
  it('includes synthetic source references in the initial answer', () => {
    const result = getDemoAnswer('Show me Margaret’s IXL units');

    expect(result.answer).toContain('P.5 Math [imessage:17560]');
    expect(result.answer).toContain('Total: 9 reported units across 3 days.');
    expect(result.answer).toContain('standalone “IXL” message was excluded');
  });

  it('omits source references when requested in a follow-up', () => {
    const result = getDemoAnswer('no need to cite message source');

    expect(result.answer).toContain('P.5 Math; P.6 Math; PP.2 English ×2');
    expect(result.answer).not.toContain('imessage:');
  });
});
