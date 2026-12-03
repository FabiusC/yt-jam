import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { buildApp } from '../app.js';
import { FakeProvider } from '../search/fake.js';

describe('built client serving', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ytjam-client-'));
  let app: Awaited<ReturnType<typeof buildApp>>['app'];

  beforeAll(async () => {
    writeFileSync(join(dir, 'index.html'), '<title>jam</title>');
    writeFileSync(join(dir, 'app.js'), 'console.log(1)');
    ({ app } = await buildApp({ provider: new FakeProvider(), clientDir: dir }));
    await app.ready();
  });
  afterAll(async () => {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  });

  test('serves assets and falls back to index.html for app routes', async () => {
    expect((await app.inject('/app.js')).body).toContain('console.log');
    expect((await app.inject('/')).body).toContain('<title>jam</title>');
    const deep = await app.inject('/j/K7QM2X');
    expect(deep.statusCode).toBe(200);
    expect(deep.body).toContain('<title>jam</title>');
  });

  test('unknown api paths and non-GETs stay 404', async () => {
    expect((await app.inject('/api/nope')).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: '/j/K7QM2X' })).statusCode).toBe(404);
  });
});
