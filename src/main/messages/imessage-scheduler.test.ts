import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IMessageReadResult } from '../../shared/contracts/app-api';
import {
  IMESSAGE_READ_INTERVAL_MS,
  startIMessageScheduler,
} from './imessage-scheduler';

const successfulRead: IMessageReadResult = {
  status: 'connected',
  messages: [],
};

describe('startIMessageScheduler', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('reads immediately and then once per hour', async () => {
    vi.useFakeTimers();
    const readMessages = vi.fn().mockResolvedValue(successfulRead);
    const stop = startIMessageScheduler(readMessages);

    expect(readMessages).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(IMESSAGE_READ_INTERVAL_MS);
    expect(readMessages).toHaveBeenCalledTimes(2);

    stop();
    await vi.advanceTimersByTimeAsync(IMESSAGE_READ_INTERVAL_MS);
    expect(readMessages).toHaveBeenCalledTimes(2);
  });

  it('does not start another read while one is still running', async () => {
    vi.useFakeTimers();
    let finishRead: ((result: IMessageReadResult) => void) | undefined;
    const readMessages = vi.fn(
      () =>
        new Promise<IMessageReadResult>((resolve) => {
          finishRead = resolve;
        }),
    );
    const stop = startIMessageScheduler(readMessages);

    expect(readMessages).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(IMESSAGE_READ_INTERVAL_MS);
    expect(readMessages).toHaveBeenCalledTimes(1);

    finishRead?.(successfulRead);
    await Promise.resolve();
    stop();
  });

});
