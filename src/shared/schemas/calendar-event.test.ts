import { describe, expect, it } from 'vitest';
import { calendarEventDraftSchema } from './calendar-event';

describe('calendarEventDraftSchema', () => {
  it('accepts a valid event with source messages', () => {
    const result = calendarEventDraftSchema.safeParse({
      title: 'Family dinner',
      startAt: '2026-12-10T18:00:00+10:00',
      endAt: '2026-12-10T19:00:00+10:00',
      sourceMessageIds: ['message-1'],
    });

    expect(result.success).toBe(true);
  });

  it('rejects events that end before they start', () => {
    const result = calendarEventDraftSchema.safeParse({
      title: 'Family dinner',
      startAt: '2026-12-10T19:00:00+10:00',
      endAt: '2026-12-10T18:00:00+10:00',
      sourceMessageIds: ['message-1'],
    });

    expect(result.success).toBe(false);
  });
});
