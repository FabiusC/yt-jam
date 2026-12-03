import { describe, expect, test, vi } from 'vitest';
import { emitAck } from './socket';

const fake = vi.hoisted(() => {
  const emit = vi.fn();
  const timeout = vi.fn(() => ({ emit }));
  return { emit, timeout };
});
vi.mock('socket.io-client', () => ({ io: () => ({ timeout: fake.timeout }) }));

describe('emitAck', () => {
  test('resolves with the server ack, waiting at most 5 s', async () => {
    fake.emit.mockImplementationOnce((_ev, _payload, cb) => cb(null, { ok: true }));
    await expect(emitAck('skip')).resolves.toEqual({ ok: true });
    expect(fake.timeout).toHaveBeenCalledWith(5000);
    expect(fake.emit).toHaveBeenCalledWith('skip', {}, expect.any(Function));
  });

  test('timeout resolves to INVALID', async () => {
    fake.emit.mockImplementationOnce((_ev, _payload, cb) => cb(new Error('timeout')));
    await expect(emitAck('add', { videoId: 'x' })).resolves.toEqual({ ok: false, error: 'INVALID' });
  });
});
