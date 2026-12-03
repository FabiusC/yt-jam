import { describe, expect, test } from 'vitest';
import { FakeProvider } from './fake.js';
import { SearchError } from './types.js';

describe('FakeProvider', () => {
  test('search returns 5 deterministic items with valid ids', async () => {
    const items = await new FakeProvider().search('daft');
    expect(items.map((v) => v.title)).toEqual([1, 2, 3, 4, 5].map((n) => `daft #${n}`));
    expect(items[0].videoId).toBe('fake1xxxxxx');
    for (const v of items) expect(v.videoId).toMatch(/^[A-Za-z0-9_-]{11}$/);
  });

  test('getVideo keeps the title seen in search', async () => {
    const f = new FakeProvider();
    const [first] = await f.search('daft');
    expect(await f.getVideo(first.videoId)).toEqual(first);
  });

  test('getVideo works for any valid id and rejects invalid ones', async () => {
    const f = new FakeProvider();
    expect((await f.getVideo('dQw4w9WgXcQ')).videoId).toBe('dQw4w9WgXcQ');
    await expect(f.getVideo('nope')).rejects.toBeInstanceOf(SearchError);
  });
});
