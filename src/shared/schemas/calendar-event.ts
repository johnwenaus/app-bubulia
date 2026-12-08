import { z } from 'zod';

const timestampSchema = z.string().refine(
  (value) => !Number.isNaN(Date.parse(value)),
  'Enter a valid date and time.',
);

export const calendarEventDraftSchema = z
  .object({
    title: z.string().trim().min(1, 'Enter an event title.'),
    startAt: timestampSchema,
    endAt: timestampSchema,
    sourceMessageIds: z.array(z.string().trim().min(1)).min(1),
  })
  .refine(
    (event) => Date.parse(event.endAt) > Date.parse(event.startAt),
    {
      message: 'The event must end after it starts.',
      path: ['endAt'],
    },
  );

export type CalendarEventDraft = z.infer<typeof calendarEventDraftSchema>;
