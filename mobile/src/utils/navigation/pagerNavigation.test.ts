import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  TAB_ORDER,
  getIndexForTab,
  getTabForIndex,
  calculatePageIndex,
  calculateScrollTarget,
  clampWithRubberBand,
  resolveSwipeTargetIndex,
  shouldPreventSwipe,
  determineBackAction,
  pushTabHistory,
  popTabHistory,
} from './pagerNavigation';

describe('Pager Navigation Unit Tests (TDD)', () => {
  describe('Tab Ordering & Index Mapping', () => {
    test('TAB_ORDER matches [chat, calendar, tasks, finance, triggers, booking, profile]', () => {
      assert.deepEqual(TAB_ORDER, ['chat', 'calendar', 'tasks', 'finance', 'triggers', 'booking', 'profile']);
    });

    test('getIndexForTab returns correct index for each tab', () => {
      assert.equal(getIndexForTab('chat'), 0);
      assert.equal(getIndexForTab('calendar'), 1);
      assert.equal(getIndexForTab('tasks'), 2);
      assert.equal(getIndexForTab('finance'), 3);
      assert.equal(getIndexForTab('triggers'), 4);
      assert.equal(getIndexForTab('booking'), 5);
      assert.equal(getIndexForTab('profile'), 6);
    });

    test('getTabForIndex returns correct tab identifier', () => {
      assert.equal(getTabForIndex(0), 'chat');
      assert.equal(getTabForIndex(1), 'calendar');
      assert.equal(getTabForIndex(2), 'tasks');
      assert.equal(getTabForIndex(3), 'finance');
      assert.equal(getTabForIndex(4), 'triggers');
      assert.equal(getTabForIndex(5), 'booking');
      assert.equal(getTabForIndex(6), 'profile');
    });

    test('getTabForIndex clamps out-of-bounds indices', () => {
      assert.equal(getTabForIndex(-1), 'chat');
      assert.equal(getTabForIndex(99), 'profile');
    });
  });

  describe('Page Index & Scroll Target Calculations', () => {
    test('calculatePageIndex computes nearest page index with rounding', () => {
      const screenWidth = 400;
      assert.equal(calculatePageIndex(0, screenWidth), 0);
      assert.equal(calculatePageIndex(190, screenWidth), 0);
      assert.equal(calculatePageIndex(210, screenWidth), 1);
      assert.equal(calculatePageIndex(400, screenWidth), 1);
      assert.equal(calculatePageIndex(590, screenWidth), 1);
      assert.equal(calculatePageIndex(610, screenWidth), 2);
      assert.equal(calculatePageIndex(800, screenWidth), 2);
      assert.equal(calculatePageIndex(1190, screenWidth), 3);
      assert.equal(calculatePageIndex(1210, screenWidth), 3);
      assert.equal(calculatePageIndex(1600, screenWidth), 4);
      assert.equal(calculatePageIndex(2000, screenWidth), 5);
      assert.equal(calculatePageIndex(2400, screenWidth), 6);
    });

    test('calculatePageIndex clamps negative and excessive offsets', () => {
      const screenWidth = 375;
      assert.equal(calculatePageIndex(-50, screenWidth), 0);
      assert.equal(calculatePageIndex(3000, screenWidth), 6);
    });

    test('calculateScrollTarget returns exact offset X in pixels', () => {
      const width = 390;
      assert.equal(calculateScrollTarget('chat', width), 0);
      assert.equal(calculateScrollTarget('calendar', width), 390);
      assert.equal(calculateScrollTarget('tasks', width), 780);
      assert.equal(calculateScrollTarget('finance', width), 1170);
      assert.equal(calculateScrollTarget('triggers', width), 1560);
      assert.equal(calculateScrollTarget('booking', width), 1950);
      assert.equal(calculateScrollTarget('profile', width), 2340);
    });
  });

  describe('Gesture Lock & Interaction Safety', () => {
    test('shouldPreventSwipe returns true if keyboard is open', () => {
      assert.equal(shouldPreventSwipe({ isKeyboardOpen: true, hasModal: false, hasSubScreen: false }), true);
    });

    test('shouldPreventSwipe returns true if modal or subscreen is open', () => {
      assert.equal(shouldPreventSwipe({ isKeyboardOpen: false, hasModal: true, hasSubScreen: false }), true);
      assert.equal(shouldPreventSwipe({ isKeyboardOpen: false, hasModal: false, hasSubScreen: true }), true);
    });

    test('shouldPreventSwipe returns false during regular screen viewing', () => {
      assert.equal(shouldPreventSwipe({ isKeyboardOpen: false, hasModal: false, hasSubScreen: false }), false);
    });
  });

  describe('Hierarchical Back Navigation', () => {
    test('sub-screen takes precedence on back press', () => {
      const action = determineBackAction({
        activeTab: 'calendar',
        hasSubScreen: true,
        hasModal: false,
      });
      assert.equal(action.type, 'CLOSE_SUBSCREEN');
      assert.equal(action.handled, true);
    });

    test('modal takes precedence when no sub-screen is open', () => {
      const action = determineBackAction({
        activeTab: 'triggers',
        hasSubScreen: false,
        hasModal: true,
      });
      assert.equal(action.type, 'CLOSE_MODAL');
      assert.equal(action.handled, true);
    });

    test('returns to chat tab when in calendar, tasks, finance, triggers, booking or profile', () => {
      for (const tab of ['calendar', 'tasks', 'finance', 'triggers', 'booking', 'profile'] as const) {
        const action = determineBackAction({
          activeTab: tab,
          hasSubScreen: false,
          hasModal: false,
        });
        assert.equal(action.type, 'NAVIGATE_TO_TAB');
        assert.equal((action as { targetTab: string }).targetTab, 'chat');
        assert.equal(action.handled, true);
      }
    });

    test('allows app exit when already on chat without modals', () => {
      const action = determineBackAction({
        activeTab: 'chat',
        hasSubScreen: false,
        hasModal: false,
      });
      assert.equal(action.type, 'EXIT_APP');
      assert.equal(action.handled, false);
    });

    test('pushTabHistory avoids duplicates and respects maxLength', () => {
      let h: ('chat' | 'calendar' | 'tasks' | 'finance' | 'triggers' | 'booking' | 'profile')[] = [];
      h = pushTabHistory(h, 'chat', 'chat');
      assert.deepEqual(h, []);
      h = pushTabHistory(h, 'chat', 'calendar');
      assert.deepEqual(h, ['chat']);
      h = pushTabHistory(h, 'chat', 'finance');
      assert.deepEqual(h, ['chat']);
      h = pushTabHistory(h, 'calendar', 'finance');
      assert.deepEqual(h, ['chat', 'calendar']);

      const capped = pushTabHistory(['chat', 'calendar', 'tasks'], 'finance', 'triggers', 3);
      assert.deepEqual(capped, ['calendar', 'tasks', 'finance']);
    });

    test('popTabHistory and determineBackAction walk back through real tab history', () => {
      // Simula navegação: chat -> calendar -> finance -> triggers
      let history = pushTabHistory([], 'chat', 'calendar');
      history = pushTabHistory(history, 'calendar', 'finance');
      history = pushTabHistory(history, 'finance', 'triggers');
      assert.deepEqual(history, ['chat', 'calendar', 'finance']);

      // Back em triggers => finance
      const a1 = determineBackAction({ activeTab: 'triggers', hasSubScreen: false, hasModal: false, tabHistory: history });
      assert.deepEqual(a1, { type: 'NAVIGATE_TO_TAB', targetTab: 'finance', handled: true });
      const p1 = popTabHistory(history);
      assert.equal(p1.targetTab, 'finance');
      history = p1.nextHistory;

      // Back em finance => calendar
      const a2 = determineBackAction({ activeTab: 'finance', hasSubScreen: false, hasModal: false, tabHistory: history });
      assert.deepEqual(a2, { type: 'NAVIGATE_TO_TAB', targetTab: 'calendar', handled: true });
      const p2 = popTabHistory(history);
      assert.equal(p2.targetTab, 'calendar');
      history = p2.nextHistory;

      // Back em calendar => chat
      const a3 = determineBackAction({ activeTab: 'calendar', hasSubScreen: false, hasModal: false, tabHistory: history });
      assert.deepEqual(a3, { type: 'NAVIGATE_TO_TAB', targetTab: 'chat', handled: true });
      const p3 = popTabHistory(history);
      assert.equal(p3.targetTab, 'chat');
      history = p3.nextHistory;

      // Back em chat => EXIT_APP
      const a4 = determineBackAction({ activeTab: 'chat', hasSubScreen: false, hasModal: false, tabHistory: history });
      assert.deepEqual(a4, { type: 'EXIT_APP', handled: false });
    });
  });

  describe('Continuous Swipe Physics (Rubber-band & Target Resolution)', () => {
    test('clampWithRubberBand preserves in-bounds values and resists out-of-bounds edges', () => {
      assert.equal(clampWithRubberBand(1.4, 0, 3), 1.4);
      const leftOver = clampWithRubberBand(-0.5, 0, 3);
      assert.ok(leftOver < 0 && leftOver > -0.2);
      const rightOver = clampWithRubberBand(3.5, 0, 3);
      assert.ok(rightOver > 3 && rightOver < 3.2);
    });

    test('resolveSwipeTargetIndex cancels short slow swipes and commits threshold/velocity swipes', () => {
      // Short slow swipe from 1 -> stays at 1
      assert.equal(
        resolveSwipeTargetIndex({
          startIndex: 1,
          currentProgress: 1.12,
          velocityX: -120,
          pageWidth: 390,
          count: 4,
        }),
        1
      );

      // Distance threshold passed -> advances to 2
      assert.equal(
        resolveSwipeTargetIndex({
          startIndex: 1,
          currentProgress: 1.3,
          velocityX: -80,
          pageWidth: 390,
          count: 4,
        }),
        2
      );

      // High velocity flick even with short distance -> goes back to 0
      assert.equal(
        resolveSwipeTargetIndex({
          startIndex: 1,
          currentProgress: 0.92,
          velocityX: 650,
          pageWidth: 390,
          count: 4,
        }),
        0
      );

      // Never skips 2 tabs in a single swipe and clamps bounds [0, count - 1]
      assert.equal(
        resolveSwipeTargetIndex({
          startIndex: 0,
          currentProgress: 2.5,
          velocityX: -2000,
          pageWidth: 390,
          count: 4,
        }),
        1
      );
      assert.equal(
        resolveSwipeTargetIndex({
          startIndex: 0,
          currentProgress: -0.4,
          velocityX: 1200,
          pageWidth: 390,
          count: 4,
        }),
        0
      );
      assert.equal(
        resolveSwipeTargetIndex({
          startIndex: 3,
          currentProgress: 3.4,
          velocityX: -1200,
          pageWidth: 390,
          count: 4,
        }),
        3
      );
    });
  });
});
