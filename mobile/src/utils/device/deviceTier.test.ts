import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { resolveDeviceTierProfile } from './deviceTierCore';

const GB = 1024 * 1024 * 1024;

describe('deviceTierCore', () => {
  it('classifies low-RAM Android (<3.5GB) as lite with conservative list/VFX budgets', () => {
    const profile = resolveDeviceTierProfile({ os: 'android', totalMemoryBytes: 2.5 * GB });
    assert.equal(profile.tier, 'lite');
    assert.equal(profile.vfxParticleCount, 6);
    assert.equal(profile.listWindowSize, 5);
  });

  it('classifies older devices (year < 2021) as lite', () => {
    const profile = resolveDeviceTierProfile({ os: 'android', deviceYearClass: 2019 });
    assert.equal(profile.tier, 'lite');
  });

  it('classifies mid-range Android as balanced', () => {
    const profile = resolveDeviceTierProfile({ os: 'android', totalMemoryBytes: 4 * GB, deviceYearClass: 2022 });
    assert.equal(profile.tier, 'balanced');
    assert.equal(profile.vfxParticleCount, 10);
  });

  it('classifies modern flagship Android as high', () => {
    const profile = resolveDeviceTierProfile({ os: 'android', totalMemoryBytes: 8 * GB, deviceYearClass: 2024 });
    assert.equal(profile.tier, 'high');
    assert.equal(profile.vfxParticleCount, 12);
    assert.equal(profile.listWindowSize, 9);
  });

  it('defaults iOS to high unless RAM is tight', () => {
    assert.equal(resolveDeviceTierProfile({ os: 'ios' }).tier, 'high');
    assert.equal(resolveDeviceTierProfile({ os: 'ios', totalMemoryBytes: 2.5 * GB }).tier, 'lite');
  });
});
