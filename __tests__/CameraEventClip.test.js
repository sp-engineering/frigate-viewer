/* eslint-env jest */
import React from 'react';
import {Button} from 'react-native';
import {Navigation} from 'react-native-navigation';
import {presentClip} from '../views/camera-event-clip/presentClip';
import {act, create} from 'react-test-renderer';
import RNFetchBlob from 'rn-fetch-blob';
import {CameraEventClip} from '../views/camera-event-clip/CameraEventClip';

jest.mock('@lunarr/vlc-player', () => 'VLCPlayer');
jest.mock('react-native-navigation', () => ({
  Navigation: {showModal: jest.fn(), updateProps: jest.fn()},
}));
jest.mock('react-native-share', () => ({open: jest.fn()}));
jest.mock('react-native-gesture-handler', () => ({
  TouchableHighlight: 'Touch',
}));
jest.mock('@ant-design/icons-react-native', () => ({IconOutline: 'Icon'}));
jest.mock('@react-native-firebase/crashlytics', () => () => ({
  recordError: jest.fn(),
}));
jest.mock('react-intl', () => ({useIntl: () => ({formatMessage: msg => msg})}));
jest.mock('../helpers/locale', () => ({
  makeMessages: (_, messages) => messages,
}));
jest.mock('../store/settings', () => ({}));
jest.mock('../store/store', () => {
  const server = {protocol: 'https', host: 'camera.test'};
  return {useAppSelector: () => server};
});
jest.mock('../components/ZoomableView', () => ({ZoomableView: 'Zoom'}));
jest.mock('../views/camera-event-clip/VideoHUD', () => ({VideoHUD: 'HUD'}));
jest.mock('../views/camera-event-clip/ProgressBar', () => ({
  ProgressBar: 'Bar',
}));
jest.mock('rn-fetch-blob', () => ({
  fs: {
    dirs: {CacheDir: '/cache'},
    stat: jest.fn().mockResolvedValue({size: 1000}),
    unlink: jest.fn().mockResolvedValue(),
  },
  config: jest.fn(({path}) => ({
    fetch: () => {
      const response = {info: () => ({status: 200}), path: () => path};
      const task = Promise.resolve(response);
      task.cancel = jest.fn();
      task.progress = () => task;
      return task;
    },
  })),
}));

const clip = appeared => (
  <CameraEventClip
    componentId="modal"
    event={{id: 'event'}}
    appeared={appeared}
  />
);

async function renderClip(appeared) {
  let screen;
  await act(async () => {
    screen = create(clip(appeared));
  });
  return screen;
}

const layout = (player, width, height) =>
  act(() => player.props.onLayout({nativeEvent: {layout: {width, height}}}));

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
});
afterEach(() => {
  jest.useRealTimers();
});

test('iOS presents a loading view before enabling playback', async () => {
  const event = {id: 'event'};
  Navigation.showModal.mockResolvedValueOnce('clip');
  const result = presentClip(event, true);
  const {component} = Navigation.showModal.mock.lastCall[0];
  expect(component.options.animations.showModal.enter.waitForRender).toBe(true);
  expect(component.options.layout.orientation).toEqual(['landscape']);
  expect(component.passProps).toEqual({event, appeared: false});
  expect(Navigation.updateProps).not.toHaveBeenCalled();
  expect(await result).toBe('clip');
  expect(Navigation.updateProps).toHaveBeenCalledWith('clip', {
    event,
    appeared: true,
  });
});

test('iOS waits for presentation and a nonzero VLC layout before opening a clip', async () => {
  const screen = await renderClip(false);
  const {root} = screen;
  expect(RNFetchBlob.fs.stat).toHaveBeenCalled();
  expect(root.findAllByType('VLCPlayer')).toHaveLength(0);

  act(() => screen.update(clip(true)));
  expect(root.findAllByType('Zoom')).toHaveLength(0);
  const player = root.findByType('VLCPlayer');
  expect(player.props.source.uri).toBeUndefined();
  layout(player, 0, 320);
  layout(player, 640, 0);
  expect(player.props.source.uri).toBeUndefined();
  layout(player, 640, 320);
  expect(player.props.source.uri).toMatch(/^\/cache\/.+\.mp4$/);
  act(() => screen.unmount());
});

test('a native error allows a fresh download and a new VLC layout', async () => {
  const screen = await renderClip(true);
  const {root} = screen;
  const player = root.findByType('VLCPlayer');
  layout(player, 640, 320);
  const path = player.props.source.uri;
  act(() => player.props.onError());
  expect(root.findAllByType('VLCPlayer')).toHaveLength(0);

  await act(async () => root.findByType(Button).props.onPress());
  expect(RNFetchBlob.fs.unlink).toHaveBeenCalledWith(path);
  const next = root.findByType('VLCPlayer');
  expect(next.props.source.uri).toBeUndefined();
  layout(next, 640, 320);
  expect(next.props.source.uri).toMatch(/^\/cache\/.+\.mp4$/);
  expect(next.props.source.uri).not.toBe(path);
  act(() => screen.unmount());
});

const advance = ms =>
  act(() => {
    jest.advanceTimersByTime(ms);
  });

test('only new bytes extend the idle timeout, even with an unknown total', async () => {
  const task = new Promise(() => {});
  task.cancel = jest.fn();
  task.progress = callback => {
    task.report = callback;
    return task;
  };
  RNFetchBlob.config.mockReturnValueOnce({fetch: () => task});
  const screen = await renderClip(true);
  advance(20000);
  task.report('100', '-1');
  advance(20000);
  task.report('100', '-1');
  expect(task.cancel).not.toHaveBeenCalled();
  advance(5000);
  expect(task.cancel).toHaveBeenCalled();
  expect(screen.root.findByType(Button)).toBeDefined();
  act(() => screen.unmount());
});

test.each(['presentation', 'layout', 'startup'])(
  'retry after a stalled %s',
  async stage => {
    const screen = await renderClip(stage !== 'presentation');
    if (stage === 'startup') {
      layout(screen.root.findByType('VLCPlayer'), 640, 320);
    }
    advance(15000);
    await act(async () => screen.root.findByType(Button).props.onPress());
    const next = screen.root.findByType('VLCPlayer');
    expect(next.props.source.uri).toBeUndefined();
    layout(next, 640, 320);
    expect(next.props.source.uri).toBeDefined();
    act(() => screen.unmount());
  },
);

test.each(['Paused', 'Playing'])(
  'controls follow native %s beyond the startup timeout',
  async type => {
    const screen = await renderClip(true);
    const player = screen.root.findByType('VLCPlayer');
    layout(player, 640, 320);
    act(() => player.props.onProgress({currentTime: 0, duration: 120}));
    act(() => player.props.onVideoStateChange({type}));
    advance(30000);
    expect(screen.root.findByType('Bar').props.paused).toBe(type === 'Paused');
    expect(screen.root.findByType('HUD').props.paused).toBe(type === 'Paused');
    act(() => screen.unmount());
  },
);
