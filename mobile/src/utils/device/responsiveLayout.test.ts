import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getCenteredContentStyle, getResponsiveLayout } from './responsiveLayoutCore';

describe('responsiveLayout', () => {
  it('classifies small screens (<375dp) as compact with tighter gutter and scaled title', () => {
    const layout = getResponsiveLayout(320, 640);
    assert.equal(layout.sizeClass, 'compact');
    assert.equal(layout.isCompact, true);
    assert.equal(layout.isTablet, false);
    assert.equal(layout.gutter, 14);
    assert.equal(layout.contentMaxWidth, undefined);
    assert.equal(layout.sheetMaxWidth, undefined);
    assert.ok(layout.titleScale < 1);
    assert.ok(layout.dockMaxWidth <= 300);
  });

  it('classifies standard phones (375..599dp) as phone with 20dp gutter and full width', () => {
    const layout = getResponsiveLayout(411, 914);
    assert.equal(layout.sizeClass, 'phone');
    assert.equal(layout.isCompact, false);
    assert.equal(layout.isTablet, false);
    assert.equal(layout.gutter, 20);
    assert.equal(layout.contentMaxWidth, undefined);
    assert.equal(layout.titleScale, 1);
  });

  it('classifies tablets (600..1023dp) with centered content and sheet max widths', () => {
    const layout = getResponsiveLayout(768, 1024);
    assert.equal(layout.sizeClass, 'tablet');
    assert.equal(layout.isTablet, true);
    assert.equal(layout.isDesktop, false);
    assert.equal(layout.gutter, 24);
    assert.equal(layout.contentMaxWidth, 700);
    assert.equal(layout.sheetMaxWidth, 520);
    assert.equal(layout.drawerWidth, 360);
    assert.equal(layout.dockMaxWidth, 480);

    const style = getCenteredContentStyle(layout);
    assert.equal(style.maxWidth, 700);
    assert.equal(style.alignSelf, 'center');
    assert.equal(style.paddingHorizontal, 24);
  });

  it('classifies wide screens (>=1024dp) as desktop/landscape tablet', () => {
    const layout = getResponsiveLayout(1280, 800);
    assert.equal(layout.sizeClass, 'desktop');
    assert.equal(layout.isTablet, true);
    assert.equal(layout.isDesktop, true);
    assert.equal(layout.isLandscape, true);
    assert.equal(layout.contentMaxWidth, 820);
    assert.equal(layout.gutter, 32);
  });

  it('falls back safely on invalid dimensions', () => {
    const layout = getResponsiveLayout(0, NaN);
    assert.equal(layout.width, 390);
    assert.equal(layout.height, 844);
    assert.equal(layout.sizeClass, 'phone');
  });
});
