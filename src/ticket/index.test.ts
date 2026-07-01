import { describe, it, expect } from 'vitest';
import { computeDedupeHash, createTicketProvider } from './index.ts';

describe('computeDedupeHash', () => {
  it('is deterministic for identical inputs', () => {
    const a = computeDedupeHash({
      route: '/admin/orders',
      errorSignature: 'TypeError id',
      candidate: 'x:1',
    });
    const b = computeDedupeHash({
      route: '/admin/orders',
      errorSignature: 'TypeError id',
      candidate: 'x:1',
    });
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{12}$/);
  });

  it('differs when the route or signature differs', () => {
    const base = computeDedupeHash({ route: '/a', errorSignature: 'e' });
    expect(computeDedupeHash({ route: '/b', errorSignature: 'e' })).not.toBe(base);
    expect(computeDedupeHash({ route: '/a', errorSignature: 'e2' })).not.toBe(base);
  });
});

describe('createTicketProvider', () => {
  it('selects the file provider', () => {
    expect(createTicketProvider('file', { dir: '/tmp/x', githubRepo: '' }).name).toBe('file');
  });
  it('selects the github provider', () => {
    expect(createTicketProvider('github', { dir: '/tmp/x', githubRepo: 'o/r' }).name).toBe(
      'github',
    );
  });
  it('falls back to file for unknown providers', () => {
    expect(createTicketProvider('nope', { dir: '/tmp/x', githubRepo: '' }).name).toBe('file');
  });
});
