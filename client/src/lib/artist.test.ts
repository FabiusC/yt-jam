import { expect, test } from 'vitest';
import { artistName } from './artist';

test.each([
  ['Sweden', 'C418 - Topic', 'C418'],
  ['Espresso', 'SabrinaCarpenterVEVO', 'Sabrina Carpenter'],
  ['Daft Punk - One More Time', 'Cool Lyrics', 'Daft Punk'],
  ['Minecraft Volume Alpha - 18 - Sweden', 'C418', 'C418'],
])('%s on %s is by %s', (title, channel, name) => {
  expect(artistName({ title, channel })).toBe(name);
});
