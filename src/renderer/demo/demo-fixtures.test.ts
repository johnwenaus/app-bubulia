import { describe, expect, it } from 'vitest';
import { getDemoAnswer } from './demo-fixtures';

describe('getDemoAnswer', () => {
  it('counts completed unit codes by date and cites the source messages', () => {
    const result = getDemoAnswer('Show me Margaret’s IXL units');
    const rows = result.answer
      .split('\n')
      .filter((line) => line.startsWith('|'));

    expect(result.answer).toContain('05 Dec 2026 (Sat)');
    expect(result.answer).toContain('07 Dec 2026 (Mon)');
    expect(result.answer).toContain('08 Dec 2026 (Tue)');
    expect(result.answer).toContain('09 Dec 2026 (Wed)');
    expect(result.answer).toContain('| 05 Dec 2026 (Sat) | 2 |');
    expect(rows.length).toBe(7);
    expect(result.answer).not.toContain('```');
    expect(rows[2]).toContain('05 Dec 2026 (Sat)');
    expect(rows[2]).toMatch(/\| 2 \|$/);
    expect(rows[3]).toContain('07 Dec 2026 (Mon)');
    expect(rows[3]).toMatch(/\| 4 \|$/);
    expect(rows[4]).toContain('08 Dec 2026 (Tue)');
    expect(rows[4]).toMatch(/\| 2 \|$/);
    expect(rows[5]).toContain('09 Dec 2026 (Wed)');
    expect(rows[5]).toMatch(/\| 3 \|$/);
    expect(rows[6]).toContain('11');
    expect(result.answer).toContain('[imessage:17329]');
    expect(result.answer).toContain('[imessage:17410]');
    expect(result.answer).toContain('| Day | Count |');
    expect(result.answer).not.toContain('```');
  });

  it('omits citations after a follow-up asks not to cite the data', () => {
    const result = getDemoAnswer('No need to cite data');
    const rows = result.answer
      .split('\n')
      .filter((line) => line.startsWith('|'));

    expect(rows.length).toBe(7);
    expect(result.answer).not.toContain('imessage:');
    expect(rows[2]).toContain('05 Dec 2026 (Sat)');
    expect(rows[3]).toContain('07 Dec 2026 (Mon)');
    expect(rows[4]).toContain('08 Dec 2026 (Tue)');
    expect(rows[5]).toContain('09 Dec 2026 (Wed)');
    expect(rows[2]).toMatch(/\| 2 \|$/);
    expect(rows[3]).toMatch(/\| 4 \|$/);
    expect(rows[4]).toMatch(/\| 2 \|$/);
    expect(rows[5]).toMatch(/\| 3 \|$/);
    expect(rows.at(-1)).toContain('11');
  });
});
