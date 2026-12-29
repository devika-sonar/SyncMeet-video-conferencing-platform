import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { generateRoomCode, isValidRoomCode, formatDuration, extractErrorMessage, getInitials } from './utils/roomUtils';

global.IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('./environment', () => ({
  __esModule: true,
  default: 'http://localhost:8000',
  getIceServers: () => ({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] })
}));

// react-scripts 5 ships Jest 27, which does not resolve react-router-dom v7 package "exports".
jest.mock(
  'react-router-dom',
  () => ({
    BrowserRouter: ({ children }) => children,
    Routes: ({ children }) => children,
    Route: ({ path, element }) => (path === '/' ? element : null),
    Link: ({ to, children, ...rest }) => (
      <a href={to} {...rest}>
        {children}
      </a>
    ),
    useNavigate: () => jest.fn(),
    useParams: () => ({ url: 'test-room-123' })
  }),
  { virtual: true }
);

test('room code generator produces valid unique codes', () => {
  const code1 = generateRoomCode();
  const code2 = generateRoomCode();
  expect(isValidRoomCode(code1)).toBe(true);
  expect(isValidRoomCode(code2)).toBe(true);
  expect(code1).not.toBe(code2);
});

test('room code validation rejects prototype pollution and invalid strings', () => {
  expect(isValidRoomCode('__proto__')).toBe(false);
  expect(isValidRoomCode('constructor')).toBe(false);
  expect(isValidRoomCode('toString')).toBe(false);
  expect(isValidRoomCode('')).toBe(false);
  expect(isValidRoomCode('bad/room name!')).toBe(false);
  expect(isValidRoomCode('team-sync_42')).toBe(true);
});

test('duration formatter, initials, and error extractor handle edge cases', () => {
  expect(formatDuration(65)).toBe('01:05');
  expect(formatDuration(3661)).toBe('01:01:01');
  expect(getInitials('Devika Sonar')).toBe('DS');
  expect(getInitials('')).toBe('G');
  expect(extractErrorMessage({ message: 'Network Error' })).toMatch(/Cannot reach the server/i);
  expect(extractErrorMessage({ response: { data: { message: 'Invalid login' } } })).toBe('Invalid login');
});

test('LandingPage renders SyncMeet hero view', () => {
  const LandingPage = require('./pages/landing').default;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);

  act(() => {
    root.render(<LandingPage />);
  });

  expect(container.textContent).toMatch(/SyncMeet/i);
  expect(container.textContent).toMatch(/Get Started/i);

  act(() => {
    root.unmount();
  });
  container.remove();
});
