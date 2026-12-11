import React from 'react';
import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

// Newer React Native versions removed StyleSheet.absoluteFillObject.
test('the toast layer fills the screen without StyleSheet.absoluteFillObject', () => {
  jest.replaceProperty(
    StyleSheet as { absoluteFillObject?: object },
    'absoluteFillObject',
    undefined,
  );
  const { ToastProvider } = require('..');

  render(<ToastProvider>{null}</ToastProvider>);

  expect(screen.getByTestId('toast-layer')).toHaveStyle({
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  });
});
