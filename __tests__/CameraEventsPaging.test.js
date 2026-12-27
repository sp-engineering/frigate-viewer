/* eslint-env jest */
import React from 'react';
import {Button, FlatList} from 'react-native';
import {act, create} from 'react-test-renderer';
import {IntlProvider} from 'react-intl';
import {Provider} from 'react-redux';
import {configureStore} from '@reduxjs/toolkit';
import {eventsStore, setFiltersRetained} from '../store/events';
import {initialSettings, saveSettings, settingsStore} from '../store/settings';
import {CameraEvents} from '../views/camera-events/CameraEvents';
import {PAGE_SIZE} from '../views/camera-events/eventPager';

jest.mock('react-native-navigation', () => ({
  Navigation: {mergeOptions: jest.fn(), updateProps: jest.fn()},
}));
jest.mock('react-native-gesture-handler', () => ({RefreshControl: 'Refresh'}));
jest.mock('@react-native-firebase/crashlytics', () => () => ({log: jest.fn()}));
jest.mock('../views/settings/useNoServer', () => ({useNoServer: jest.fn()}));
jest.mock('../views/camera-events/CameraEvent', () => ({CameraEvent: 'Row'}));
jest.mock('../views/camera-events/Share', () => ({Share: 'Share'}));
jest.mock('../store/store', () => {
  const {useDispatch, useSelector} = require('react-redux');
  return {useAppDispatch: useDispatch, useAppSelector: useSelector};
});
const mockGet = jest.fn();
jest.mock('../helpers/rest', () => ({useRest: () => ({get: mockGet})}));

const page = Array.from({length: PAGE_SIZE}, (_, index) => ({
  id: String(index),
  start_time: PAGE_SIZE - index + 0.25,
}));
const favorite = {id: 'favorite', start_time: 300};
let screen;
let store;
const list = () => screen.root.findByType(FlatList).props;
const retry = () => screen.root.findByType(Button).props.onPress();
const lastQuery = () => mockGet.mock.lastCall[2].queryParams;

beforeEach(async () => {
  mockGet.mockReset().mockResolvedValueOnce(page);
  store = configureStore({
    reducer: {events: eventsStore.reducer, settings: settingsStore.reducer},
  });
  store.dispatch(
    saveSettings({...initialSettings, servers: [{host: 'camera.test'}]}),
  );
  await act(async () => {
    screen = create(
      <Provider store={store}>
        <IntlProvider locale="en">
          <CameraEvents componentId="events" />
        </IntlProvider>
      </Provider>,
    );
  });
});

afterEach(() => act(() => screen.unmount()));

test('switching filters discards a pending page from the old list', async () => {
  expect(list().data).toEqual(page);
  expect(lastQuery().before).toBeUndefined();
  let finishOldPage;
  mockGet.mockReturnValueOnce(
    new Promise(resolve => {
      finishOldPage = resolve;
    }),
  );
  act(() => {
    list().onEndReached();
    list().onEndReached();
  });
  expect(mockGet).toHaveBeenCalledTimes(2);
  expect(lastQuery().before).toBe('1.25');

  mockGet.mockResolvedValueOnce([favorite]);
  await act(async () => {
    store.dispatch(setFiltersRetained(true));
  });
  expect(lastQuery().favorites).toBe('1');
  expect(lastQuery().before).toBeUndefined();
  expect(list().data).toEqual([favorite]);
  await act(async () => finishOldPage([{id: 'old', start_time: 1}]));
  expect(list().data).toEqual([favorite]);
});

test('retrying a failed refresh replaces the previous rows', async () => {
  mockGet.mockRejectedValueOnce(new Error('offline'));
  await act(async () => list().refreshControl.props.onRefresh());
  expect(list().data).toEqual(page);
  expect(list().ListHeaderComponent).toBeTruthy();
  expect(list().refreshControl.props.refreshing).toBe(false);
  expect(list().onEndReached).toBeUndefined();

  mockGet.mockResolvedValueOnce([favorite, page[0]]);
  await act(retry);
  expect(lastQuery().before).toBeUndefined();
  expect(list().data).toEqual([favorite, page[0]]);
  expect(list().ListHeaderComponent).toBeNull();
});

test('retrying the next page preserves the cursor and rows', async () => {
  mockGet.mockRejectedValueOnce(new Error('offline'));
  await act(async () => list().onEndReached());
  const older = {id: 'older', start_time: 1};
  mockGet.mockResolvedValueOnce([older]);
  await act(retry);
  expect(lastQuery().before).toBe('1.25');
  expect(list().data).toEqual([...page, older]);
});

test('deleting a row while loading more does not bring it back', async () => {
  const older = {id: 'older', start_time: 1};
  const row = list().renderItem({item: page[0]});
  mockGet.mockResolvedValueOnce([page[0], older]);
  await act(async () => {
    const pending = list().onEndReached();
    row.props.onDelete([page[0].id]);
    await pending;
  });
  expect(list().data).toEqual([...page.slice(1), older]);
});

test('switching servers ignores a failed refresh from the old server', async () => {
  let failRefresh;
  mockGet.mockReturnValueOnce(
    new Promise((_, reject) => {
      failRefresh = reject;
    }),
  );
  act(() => list().refreshControl.props.onRefresh());
  mockGet.mockResolvedValueOnce([favorite]);
  await act(async () => {
    store.dispatch(
      saveSettings({...initialSettings, servers: [{host: 'other.test'}]}),
    );
  });
  expect(mockGet.mock.lastCall[0].host).toBe('other.test');
  expect(lastQuery().before).toBeUndefined();
  await act(async () => failRefresh(new Error('offline')));
  expect(list().data).toEqual([favorite]);
  expect(list().ListHeaderComponent).toBeNull();
  expect(list().refreshControl.props.refreshing).toBe(false);
});
