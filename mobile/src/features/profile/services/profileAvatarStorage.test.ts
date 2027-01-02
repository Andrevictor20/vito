import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { resolveEffectiveAvatarUrl, resolveMediaUrl } from './profileAvatarStorage';

describe('profileAvatarStorage — isolamento e resolução de URL', () => {
  it('resolve URL relativa do backend usando baseUrl ativa', () => {
    const resolved = resolveMediaUrl(
      '/api/v1/public/avatars/user-123?v=1700000000',
      'https://vito.rasppi.cloud/'
    );
    assert.equal(resolved, 'https://vito.rasppi.cloud/api/v1/public/avatars/user-123?v=1700000000');
  });

  it('preserva URLs absolutas (https, data, file, blob)', () => {
    assert.equal(resolveMediaUrl('https://lh3.googleusercontent.com/photo.jpg', 'https://vito.rasppi.cloud'), 'https://lh3.googleusercontent.com/photo.jpg');
    assert.equal(resolveMediaUrl('data:image/jpeg;base64,abc', 'https://vito.rasppi.cloud'), 'data:image/jpeg;base64,abc');
    assert.equal(resolveMediaUrl('file:///tmp/avatar.jpg', 'https://vito.rasppi.cloud'), 'file:///tmp/avatar.jpg');
  });

  it('resolveEffectiveAvatarUrl prioriza customUri, respeita hideGoogle e usa googleUrl', () => {
    assert.equal(
      resolveEffectiveAvatarUrl('https://google/a.png', '/api/v1/public/avatars/u1?v=1', false, 'https://api.vito'),
      'https://api.vito/api/v1/public/avatars/u1?v=1'
    );
    assert.equal(
      resolveEffectiveAvatarUrl('https://google/a.png', null, true, 'https://api.vito'),
      null
    );
    assert.equal(
      resolveEffectiveAvatarUrl('/api/v1/public/avatars/u2?v=2', null, false, 'https://api.vito'),
      'https://api.vito/api/v1/public/avatars/u2?v=2'
    );
  });
});
