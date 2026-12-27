/* eslint-env jest */
import React from 'react';
import {AppState, Image} from 'react-native';
import {act, create} from 'react-test-renderer';
import {initialSettings} from '../store/settings';
import {CameraPreview} from '../views/camera-preview/CameraPreview';
import {CamerasList} from '../views/cameras-list/CamerasList';

jest.mock('react-native-navigation', () => ({
  Navigation: {
    events: () => ({registerComponentListener: mockRegister}),
    mergeOptions: jest.fn(),
  },
}));
jest.mock('react-native-ui-lib', () => ({View: 'View', Carousel: 'Carousel'}));
jest.mock('react-native-gesture-handler', () => ({
  TouchableWithoutFeedback: 'Touchable',
  RefreshControl: 'Refresh',
}));
jest.mock('react-intl', () => ({
  useIntl: () => ({formatMessage: text => text}),
}));
jest.mock('../helpers/locale', () => ({
  makeMessages: (_, messages) => messages,
}));
jest.mock('../views/menu/menuHelpers', () => ({useMenu: jest.fn()}));
jest.mock('../views/settings/useNoServer', () => ({useNoServer: jest.fn()}));
jest.mock('../components/ZoomableImage', () => ({ZoomableImage: 'Preview'}));
jest.mock('../views/cameras-list/CameraLabels', () => ({
  CameraLabels: 'Labels',
}));
jest.mock('../views/cameras-list/LastEvent', () => ({LastEvent: 'LastEvent'}));
jest.mock('../store/store', () => ({
  useAppSelector: selector => selector(mockState),
  useAppDispatch: () => jest.fn(),
}));
jest.mock('../helpers/rest', () => ({
  useRest: () => ({get: mockGet}),
  authorizationHeader: () => ({}),
  buildServerApiUrl: () => 'https://camera.test/api',
}));

const mockState = {
  settings: {v1: {...initialSettings, servers: [{host: 'camera.test'}]}},
  events: {available: {cameras: ['garage']}},
};
const mockGet = jest.fn((_, path) =>
  Promise.resolve(
    path === 'config'
      ? {cameras: {garage: {zones: {}}}, objects: {track: []}}
      : [],
  ),
);
const mockRegister = jest.fn();
const request = Image.getSizeWithHeaders;
let screen, appState, visibility;

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  AppState.addEventListener.mockImplementation((_, listener) => {
    appState = listener;
    return {remove: jest.fn()};
  });
  mockRegister.mockImplementation(listener => {
    visibility = listener;
    return {remove: jest.fn()};
  });
});

afterEach(() => {
  act(() => screen.unmount());
  jest.useRealTimers();
});

test('a late live frame cannot restart a covered or backgrounded preview', () => {
  act(() => {
    screen = create(<CameraPreview cameraName="garage" componentId="live" />);
  });
  act(() => appState('active'));
  act(() => request.mock.calls[0][2](640, 360));
  const first = screen.root.findByType('Preview').props;
  act(() => {
    jest.advanceTimersByTime(100);
    first.onLoad();
    jest.advanceTimersByTime(20000);
  });
  expect(request).toHaveBeenCalledTimes(2);

  act(() => visibility.componentDidDisappear());
  act(() => request.mock.calls[1][2](640, 360));
  act(() => first.onLoad());
  act(() => appState('background'));
  act(() => visibility.componentDidAppear());
  act(() => {
    jest.advanceTimersByTime(60000);
  });
  expect(request).toHaveBeenCalledTimes(2);
  expect(screen.root.findByType('Preview').props.source.uri).toBe(
    first.source.uri,
  );

  act(() => appState('active'));
  expect(request).toHaveBeenCalledTimes(3);
});

test('camera thumbnails and latest events pause and resume together', async () => {
  await act(async () => {
    screen = create(<CamerasList componentId="list" />);
  });
  await act(async () => appState('active'));
  const eventCalls = () =>
    mockGet.mock.calls.filter(([, path]) => path === 'events');
  expect(eventCalls()).toHaveLength(1);
  expect(request).toHaveBeenCalledTimes(1);
  act(() => request.mock.calls[0][2](640, 360));
  act(() => visibility.componentDidDisappear());
  act(() => {
    jest.advanceTimersByTime(60000);
  });
  expect(eventCalls()).toHaveLength(1);
  expect(request).toHaveBeenCalledTimes(1);

  await act(async () => visibility.componentDidAppear());
  expect(eventCalls()).toHaveLength(2);
  expect(request).toHaveBeenCalledTimes(2);
  act(() => request.mock.calls[1][3](new Error('offline')));
  await act(async () => {
    jest.advanceTimersByTime(10000);
  });
  expect(eventCalls()).toHaveLength(3);
  expect(request).toHaveBeenCalledTimes(3);
  act(() => appState('background'));
  act(() => {
    jest.advanceTimersByTime(60000);
  });
  expect(eventCalls()).toHaveLength(3);
  expect(request).toHaveBeenCalledTimes(3);
});
