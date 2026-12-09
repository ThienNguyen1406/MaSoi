import { describe, expect, it } from 'vitest';
import { sniffGameSfx } from './game-sfx-sniff';

const ctx = { myUserId: 'me', playerIds: ['a', 'me', 'c'] };

describe('sniffGameSfx', () => {
  it('plays turn when it becomes my turn', () => {
    const prev = { turn: 'a' };
    const next = { turn: 'me' };
    expect(sniffGameSfx(prev, next, ctx)).toEqual(['turn']);
  });

  it('plays win when I top the ranking', () => {
    expect(sniffGameSfx({ finished: false }, { finished: true, ranking: ['me'] }, ctx)).toEqual(['win']);
  });

  it('stays silent on first paint (caller skips)', () => {
    expect(sniffGameSfx(undefined, { turn: 'me' }, ctx)).toEqual(['turn']);
  });

  it('plays play on lastEvent', () => {
    expect(sniffGameSfx({ lastEvent: { kind: 'pass' } }, { lastEvent: { kind: 'play' } }, ctx)).toEqual(['play']);
  });
});