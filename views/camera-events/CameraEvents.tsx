import React, {useEffect, useMemo, useRef, useState} from 'react';
import {useIntl} from 'react-intl';
import {Button, Dimensions, FlatList, Text, ToastAndroid} from 'react-native';
import {Navigation, NavigationFunctionComponent} from 'react-native-navigation';
import {useRest} from '../../helpers/rest';
import {
  selectFiltersCameras,
  selectFiltersLabels,
  selectFiltersRetained,
  selectFiltersZones,
} from '../../store/events';
import {
  selectEventsLockLandscapePlaybackOrientation,
  selectEventsNumColumns,
  selectEventsSnapshotHeight,
  selectServer,
  setEventSnapshotHeight,
} from '../../store/settings';
import {useAppDispatch, useAppSelector} from '../../store/store';
import {
  filterButton,
  useEventsFilters,
} from '../events-filters/eventsFiltersHelpers';
import {menuButton, useMenu} from '../menu/menuHelpers';
import {CameraEvent, ICameraEvent} from './CameraEvent';
import {EventPager, PAGE_SIZE} from './eventPager';
import {messages} from './messages';
import {useNoServer} from '../settings/useNoServer';
import {Background} from '../../components/Background';
import {useOrientation} from '../../helpers/screen';
import {Share} from './Share';
import {useStyles} from '../../helpers/colors';
import {Refresh} from '../../components/Refresh';

export interface ICameraEventsProps {
  cameraNames?: string[];
  retained?: boolean;
}

export const CameraEvents: NavigationFunctionComponent<ICameraEventsProps> = ({
  cameraNames,
  retained,
  componentId,
}) => {
  const isSpecificCamera = useMemo(
    () => cameraNames && cameraNames.length === 1,
    [cameraNames],
  );
  useNoServer();
  useMenu(
    componentId,
    !retained
      ? isSpecificCamera
        ? 'camerasList'
        : 'cameraEvents'
      : 'retained',
  );
  useEventsFilters(componentId, cameraNames);

  const styles = useStyles(({theme}) => ({
    noEvents: {
      padding: 20,
      color: theme.text,
      textAlign: 'center',
    },
  }));

  const listRef = useRef<FlatList<ICameraEvent>>(null);
  const [refreshing, setRefreshing] = useState(true);
  const [events, setEvents] = useState<ICameraEvent[]>([]);
  const pager = useRef<EventPager<ICameraEvent>>();
  const [failedPage, setFailedPage] = useState<'refresh' | 'more'>();
  const [snapshotDimensions, setSnapshotDimensions] =
    useState<[number, number]>();
  const [sharedEvent, setSharedEvent] = useState<ICameraEvent>();
  const dispatch = useAppDispatch();
  const server = useAppSelector(selectServer);
  const numColumns = useAppSelector(selectEventsNumColumns);
  const snapshotHeight = useAppSelector(selectEventsSnapshotHeight);
  const filtersCameras = useAppSelector(selectFiltersCameras);
  const filtersLabels = useAppSelector(selectFiltersLabels);
  const filtersZones = useAppSelector(selectFiltersZones);
  const filtersRetained = useAppSelector(selectFiltersRetained);
  const lockLandscapePlaybackOrientation = useAppSelector(
    selectEventsLockLandscapePlaybackOrientation,
  );
  const intl = useIntl();
  const {orientation, setComponentId} = useOrientation();
  const {get} = useRest();

  const filterCount = useMemo(
    () =>
      (filtersCameras.length || 0) +
      (filtersLabels.length || 0) +
      (filtersZones.length || 0) +
      (filtersRetained ? 1 : 0),
    [filtersCameras, filtersLabels, filtersZones, filtersRetained],
  );

  useEffect(() => {
    Navigation.mergeOptions(componentId, {
      topBar: retained
        ? {
            title: {
              text: intl.formatMessage(messages['topBar.retained.title']),
            },
            leftButtons: [menuButton],
            rightButtons: [filterButton(filterCount)],
          }
        : isSpecificCamera
        ? {
            title: {
              text: intl.formatMessage(
                messages['topBar.specificCamera.title'],
                {cameraName: cameraNames![0]},
              ),
            },
            rightButtons: [filterButton(filterCount)],
          }
        : {
            title: {
              text: intl.formatMessage(messages['topBar.general.title']),
            },
            leftButtons: [menuButton],
            rightButtons: [filterButton(filterCount)],
          },
    });
  }, [componentId, intl, cameraNames, filterCount, retained, isSpecificCamera]);

  useEffect(() => {
    Navigation.updateProps('FilterButton', {
      count: filterCount,
    });
  }, [filterCount]);

  const eventsQueryParams = useMemo(
    () => ({
      ...(cameraNames
        ? {cameras: cameraNames.join(',')}
        : filtersCameras.length > 0
        ? {cameras: filtersCameras.join(',')}
        : {}),
      ...(filtersLabels.length > 0 ? {labels: filtersLabels.join(',')} : {}),
      ...(filtersZones.length > 0 ? {zones: filtersZones.join(',')} : {}),
      favorites: retained || filtersRetained ? '1' : '0',
      limit: String(PAGE_SIZE),
      include_thumbnails: '0',
    }),
    [
      cameraNames,
      retained,
      filtersCameras,
      filtersLabels,
      filtersZones,
      filtersRetained,
    ],
  );

  const loadPage = async (first: boolean) => {
    if (first) {
      setFailedPage(undefined);
      pager.current = new EventPager<ICameraEvent>();
      setRefreshing(true);
    }
    const current = pager.current;
    if (!current) {
      return;
    }

    try {
      const page = await current.next(before =>
        get<ICameraEvent[]>(server, 'events', {
          queryParams: {
            ...eventsQueryParams,
            ...(before !== undefined ? {before: String(before)} : {}),
          },
        }),
      );
      if (!page || current !== pager.current) {
        return;
      }
      setFailedPage(undefined);
      if (first) {
        setEvents(page);
        listRef.current?.scrollToOffset({offset: 0, animated: false});
      } else if (page.length) {
        setEvents(previous => [...previous, ...page]);
      }
    } catch {
      if (current === pager.current) {
        setFailedPage(first ? 'refresh' : 'more');
      }
    } finally {
      if (first && current === pager.current) {
        setRefreshing(false);
      }
    }
  };

  const refresh = () => {
    if (server.host) {
      loadPage(true);
    }
  };

  useEffect(() => {
    setEvents([]);
    if (server.host) {
      refresh();
    } else {
      setFailedPage(undefined);
      setRefreshing(false);
    }
    return () => {
      pager.current = undefined;
    };
    // useRest returns a new get function on each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [server, eventsQueryParams]);

  const retry = failedPage ? (
    <Button
      title={intl.formatMessage(messages['action.retry'])}
      onPress={() => loadPage(failedPage === 'refresh')}
    />
  ) : null;

  const onDelete = (deletedIds: string[]) => {
    setEvents(previous =>
      previous.filter(event => !deletedIds.includes(event.id)),
    );
  };

  const onSnapshotDimensions = (width: number, height: number) => {
    if (!snapshotDimensions) {
      setSnapshotDimensions([width, height]);
    }
  };

  useEffect(() => {
    if (snapshotDimensions) {
      const [width, height] = snapshotDimensions;
      const proportion = height / width;
      const windowWidth = Dimensions.get('window').width;
      const newHeight = (windowWidth * proportion) / numColumns;
      if (newHeight !== snapshotHeight) {
        dispatch(setEventSnapshotHeight(newHeight));
      }
    }
  }, [snapshotDimensions, numColumns, orientation]);

  const showEventClip = (event: ICameraEvent) => {
    if (event.has_clip) {
      Navigation.showModal({
        component: {
          name: 'CameraEventClip',
          passProps: {
            event,
          },
          options: {
            layout: {
              orientation: [
                lockLandscapePlaybackOrientation ? 'sensorLandscape' : 'sensor',
              ],
            },
          },
        },
      }).then(componentId => {
        setComponentId(componentId);
      });
    } else {
      ToastAndroid.showWithGravity(
        intl.formatMessage(messages['toast.noClip']),
        ToastAndroid.LONG,
        ToastAndroid.TOP,
      );
    }
  };

  return (
    <Background>
      <FlatList
        key={numColumns}
        ListEmptyComponent={
          !refreshing && !failedPage ? (
            <Text style={styles.noEvents}>
              {intl.formatMessage(messages['noEvents'])}
            </Text>
          ) : null
        }
        ref={listRef}
        data={events}
        renderItem={({item}) => (
          <CameraEvent
            {...item}
            componentId={componentId}
            onDelete={onDelete}
            onSnapshotDimensions={onSnapshotDimensions}
            onEventPress={showEventClip}
            onShare={setSharedEvent}
          />
        )}
        keyExtractor={data => data.id}
        initialNumToRender={30}
        onEndReached={
          refreshing || failedPage ? undefined : () => loadPage(false)
        }
        ListHeaderComponent={failedPage === 'refresh' ? retry : null}
        ListFooterComponent={failedPage === 'more' ? retry : null}
        onEndReachedThreshold={0.5}
        numColumns={numColumns}
        refreshControl={<Refresh refreshing={refreshing} onRefresh={refresh} />}
      />
      <Share event={sharedEvent} onDismiss={() => setSharedEvent(undefined)} />
    </Background>
  );
};
