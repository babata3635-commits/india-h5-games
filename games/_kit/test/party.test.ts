import { describe, expect, it } from 'vitest';
import { parseRoomCode } from '../src/party';

describe('parseRoomCode', () => {
  it('accepts a typed code in any case or spacing', () => {
    expect(parseRoomCode('abc234')).toBe('ABC234');
    expect(parseRoomCode(' A B C 2 3 4 ')).toBe('ABC234');
    expect(parseRoomCode('ABC-234')).toBe('ABC234');
  });
  it('pulls the code out of a pasted invite', () => {
    expect(
      parseRoomCode(
        'Join my Rangoli Blocks battle! https://sunqq.app/r/rangoli-blocks?room=xk7m2p',
      ),
    ).toBe('XK7M2P');
  });
  it('rejects bad codes', () => {
    expect(parseRoomCode('')).toBeNull();
    expect(parseRoomCode('ABC23')).toBeNull();
    expect(parseRoomCode('ABC2340')).toBeNull();
    expect(parseRoomCode('ABCO10')).toBeNull(); // O, 1, 0 are never used
  });
});
