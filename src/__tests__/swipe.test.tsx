import React from 'react';
import { act, render, screen } from '@testing-library/react-native';
import { toast, ToastProvider, type ToastProviderProps } from '..';

jest.useFakeTimers();

const HIDE_MS = 400;
const advance = (ms: number) => act(() => jest.advanceTimersByTime(ms));
const show = (fn: () => unknown) => act(() => void fn());

const renderProvider = (props: Partial<ToastProviderProps> = {}) =>
  render(<ToastProvider {...props}>{null}</ToastProvider>);

const swipeView = () => {
  let node = screen.getByTestId('toast').parent;
  while (node && typeof node.type !== 'string') node = node.parent;
  if (!node) throw new Error('Outer swipe view not found');
  return node;
};

const currentTranslateX = () => {
  const style = Object.assign({}, ...[swipeView().props.style].flat(Infinity)) as {
    transform?: Array<{ translateX?: number }>;
  };
  return style.transform?.[0]?.translateX ?? 0;
};

const touchEvent = (
  x: number,
  y: number,
  prevX: number,
  prevY: number,
  time: number,
  prevTime: number,
) => ({
  nativeEvent: {
    touches: [{ identifier: 0, pageX: x, pageY: y, timestamp: time }],
    changedTouches: [{ identifier: 0, pageX: x, pageY: y, timestamp: time }],
  },
  touchHistory: {
    numberActiveTouches: 1,
    indexOfSingleActiveTouch: 0,
    mostRecentTimeStamp: time,
    touchBank: [
      {
        touchActive: true,
        currentTimeStamp: time,
        currentPageX: x,
        currentPageY: y,
        previousTimeStamp: prevTime,
        previousPageX: prevX,
        previousPageY: prevY,
        startTimeStamp: 1,
        startPageX: 0,
        startPageY: 0,
      },
    ],
  },
});

function beginSwipe({ dx, dy = 0, dt = 500 }: { dx: number; dy?: number; dt?: number }) {
  const horizontal = Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy);
  const claimX = horizontal ? Math.sign(dx) * 11 : dx;
  const claimY = horizontal ? (dy * 11) / Math.abs(dx) : dy;

  let granted = false;
  act(() => {
    const view = swipeView();
    const start = touchEvent(0, 0, 0, 0, 1, 0);
    view.props.onStartShouldSetResponderCapture?.(start);
    if (view.props.onStartShouldSetResponder?.(start)) {
      granted = true;
      view.props.onResponderGrant?.(start);
    }

    const claim = touchEvent(claimX, claimY, 0, 0, 10, 1);
    view.props.onMoveShouldSetResponderCapture?.(claim);
    if (!granted && view.props.onMoveShouldSetResponder?.(claim)) {
      granted = true;
      view.props.onResponderGrant?.(claim);
    }

    if (granted) {
      const move = touchEvent(claimX + dx, claimY + dy, claimX, claimY, 10 + dt, 10);
      view.props.onResponderMove?.(move);
    }
  });

  const end = touchEvent(claimX + dx, claimY + dy, claimX, claimY, 10 + dt, 10);
  return {
    granted,
    release: () => {
      if (granted) act(() => swipeView().props.onResponderRelease?.(end));
    },
    terminate: () => {
      if (granted) act(() => swipeView().props.onResponderTerminate?.(end));
    },
  };
}

const swipe = (gesture: { dx: number; dy?: number; dt?: number }) => {
  const active = beginSwipe(gesture);
  active.release();
  return active.granted;
};

describe('swipe to dismiss', () => {
  test.each([120, -120])('a long swipe (%d pt) slides the toast out and dismisses it', (dx) => {
    const onHide = jest.fn();
    renderProvider();
    show(() => toast.info('Swipe me', { duration: Infinity, onHide }));

    expect(swipe({ dx, dt: 500 })).toBe(true);
    advance(150);
    expect(Math.sign(currentTranslateX())).toBe(Math.sign(dx));
    expect(Math.abs(currentTranslateX())).toBeGreaterThan(Math.abs(dx));

    advance(HIDE_MS);
    expect(screen.queryByText('Swipe me')).toBeNull();
    expect(onHide).toHaveBeenCalledTimes(1);
  });

  test.each([40, -40])('a fast flick (%d pt) dismisses even when the distance is short', (dx) => {
    renderProvider();
    show(() => toast.info('Flick me', { duration: Infinity }));

    // |dx| = 40 <= 80, |vx| = 40 / 50 = 0.8 > 0.5
    expect(swipe({ dx, dt: 50 })).toBe(true);
    advance(HIDE_MS);

    expect(screen.queryByText('Flick me')).toBeNull();
  });

  test('a short slow swipe does not dismiss and springs the toast back', () => {
    renderProvider();
    show(() => toast.info('Stay here', { duration: Infinity }));

    const gesture = beginSwipe({ dx: 40, dt: 500 });
    expect(gesture.granted).toBe(true);
    expect(currentTranslateX()).toBe(40);

    gesture.release();
    advance(2000);

    expect(screen.getByText('Stay here')).toBeTruthy();
    expect(currentTranslateX()).toBeCloseTo(0, 0);
  });

  test('small movements and vertical drags do not capture the gesture', () => {
    renderProvider();
    show(() => toast.info('Scrollable', { duration: Infinity }));

    expect(swipe({ dx: 5 })).toBe(false);
    expect(swipe({ dx: 30, dy: 50 })).toBe(false);
    expect(currentTranslateX()).toBe(0);
    expect(screen.getByText('Scrollable')).toBeTruthy();
  });

  test('a toast with dismissible: false ignores swipes', () => {
    renderProvider();
    show(() => toast.info('Locked', { duration: Infinity, dismissible: false }));

    expect(swipe({ dx: 120 })).toBe(false);
    advance(HIDE_MS);

    expect(screen.getByText('Locked')).toBeTruthy();
  });

  test('the countdown pauses during a swipe and resumes when a short swipe is released', () => {
    renderProvider();
    show(() => toast.info('Reading while dragging', { duration: 3000 }));
    advance(1000);

    const gesture = beginSwipe({ dx: 40, dt: 500 });
    advance(10_000);
    expect(screen.getByText('Reading while dragging')).toBeTruthy();

    gesture.release();
    advance(1900);
    expect(screen.getByText('Reading while dragging')).toBeTruthy();

    advance(100 + HIDE_MS);
    expect(screen.queryByText('Reading while dragging')).toBeNull();
  });

  test('an interrupted swipe springs back and resumes the countdown', () => {
    renderProvider();
    show(() => toast.info('Interrupted', { duration: 3000 }));
    advance(1000);

    const gesture = beginSwipe({ dx: 40, dt: 500 });
    expect(currentTranslateX()).toBe(40);
    advance(5000);
    expect(screen.getByText('Interrupted')).toBeTruthy();

    gesture.terminate();
    advance(1900);
    expect(screen.getByText('Interrupted')).toBeTruthy();
    expect(currentTranslateX()).toBeCloseTo(0, 0);

    advance(100 + HIDE_MS);
    expect(screen.queryByText('Interrupted')).toBeNull();
  });
});
