import type { IMessageReadResult } from '../../shared/contracts/app-api';
import { readMessagesFromPast24Hours } from './imessage-reader';

export const IMESSAGE_READ_INTERVAL_MS = 60 * 60 * 1000;

export function startIMessageScheduler(
  readMessages: () => Promise<IMessageReadResult> =
    readMessagesFromPast24Hours,
): () => void {
  let stopped = false;
  let reading = false;

  const read = async (): Promise<void> => {
    if (stopped || reading) {
      return;
    }

    reading = true;
    try {
      const result = await readMessages();
      if (result.status !== 'connected') {
        console.error(
          'Scheduled iMessage read failed.',
          result.error ?? result.status,
        );
      } else {
        if (result.contactNamesWarning) {
          console.warn(result.contactNamesWarning);
        }
      }
    } catch (error) {
      console.error('Scheduled iMessage read failed.', error);
    } finally {
      reading = false;
    }
  };

  void read();
  const timer = setInterval(() => {
    void read();
  }, IMESSAGE_READ_INTERVAL_MS);

  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
