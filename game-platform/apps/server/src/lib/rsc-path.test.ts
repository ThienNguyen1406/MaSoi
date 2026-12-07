import { describe, expect, it } from 'vitest';
import { rscAssetPath } from './rsc-path';

describe('rscAssetPath', () => {
  it('maps dotted segment payloads to the exported nested files', () => {
    expect(rscAssetPath('/history/__next.history.__PAGE__.txt')).toBe('/history/__next.history/__PAGE__.txt');
    expect(rscAssetPath('/admin/games/__next.admin.games.__PAGE__.txt')).toBe('/admin/games/__next.admin/games/__PAGE__.txt');
    expect(rscAssetPath('/forgot-password/__next.forgot-password.__PAGE__.txt')).toBe('/forgot-password/__next.forgot-password/__PAGE__.txt');
  });
  it('leaves files that already exist alone', () => {
    expect(rscAssetPath('/__next.__PAGE__.txt')).toBeNull();
    expect(rscAssetPath('/history/__next._tree.txt')).toBeNull();
    expect(rscAssetPath('/history/index.txt')).toBeNull();
  });
});
