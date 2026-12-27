import React, {FC, useEffect, useMemo, useRef, useState} from 'react';
import type {PropsWithChildren} from 'react';
import {Dimensions, StyleSheet, Text, View} from 'react-native';
import {Navigation} from 'react-native-navigation';
import {Carousel} from 'react-native-ui-lib';
import {useCameraFrame} from '../camera-preview/useCameraFrame';
import {useAppDispatch, useAppSelector} from '../../store/store';
import {
  selectCamerasactionWhenPressed,
  selectCamerasLiveView,
  selectCamerasNumColumns,
  selectCamerasPreviewHeight,
  selectCamerasRefreshFrequency,
  selectEventsLockLandscapePlaybackOrientation,
  selectServer,
  setCameraPreviewHeight,
} from '../../store/settings';
import {CameraLabels} from './CameraLabels';
import {setFiltersLabels, setFiltersZones} from '../../store/events';
import {ImagePreview} from './ImagePreview';
import {useRest} from '../../helpers/rest';
import {ICameraEvent} from '../camera-events/CameraEvent';
import {LastEvent} from './LastEvent';

const stylesFn = (numColumns: number) =>
  StyleSheet.create({
    cameraTileTitle: {
      position: 'absolute',
      left: 2,
      top: 1,
      width: '100%',
      paddingVertical: 5 / numColumns,
      paddingHorizontal: 14 / numColumns,
      fontSize: 16 / numColumns,
      fontWeight: '300',
      color: 'white',
      backgroundColor: '#00000040',
    },
  });

type CameraTileProps = PropsWithChildren<{
  componentId: string;
  cameraName: string;
  active: boolean;
}>;

export const CameraTile: FC<CameraTileProps> = ({
  cameraName,
  componentId,
  active,
}) => {
  const frame = useCameraFrame(cameraName, active);
  const [lastEvent, setLastEvent] = useState<ICameraEvent>();
  const dispatch = useAppDispatch();
  const server = useAppSelector(selectServer);
  const refreshFrequency = useAppSelector(selectCamerasRefreshFrequency);
  const previewHeight = useAppSelector(selectCamerasPreviewHeight);
  const [cameraHeight, setCameraHeight] = useState<number>();
  const liveView = useAppSelector(selectCamerasLiveView);
  const numColumns = useAppSelector(selectCamerasNumColumns);
  const actionWhenPressed = useAppSelector(selectCamerasactionWhenPressed);
  const lockLandscapePlaybackOrientation = useAppSelector(
    selectEventsLockLandscapePlaybackOrientation,
  );
  const {get} = useRest();
  // useRest creates a new function on every render, including each live frame.
  const request = useRef(get);
  useEffect(() => {
    request.current = get;
  }, [get]);

  useEffect(() => {
    if (!active || !server.host) {
      return;
    }
    let current = true;
    let pending = false;
    const getLastEvent = () => {
      if (!current || pending) {
        return;
      }
      pending = true;
      request
        .current<ICameraEvent[]>(server, 'events', {
          queryParams: {
            cameras: cameraName,
            limit: '1',
            include_thumbnails: '0',
          },
        })
        .then(data => {
          if (current) {
            setLastEvent(data[0]);
          }
        })
        .catch(() => {
          // useRest already reported the error. Retry on the next tick.
        })
        .finally(() => {
          pending = false;
        });
    };

    getLastEvent();
    const timer = setInterval(getLastEvent, refreshFrequency * 1000);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [active, cameraName, server, refreshFrequency]);

  const showCameraEvents = () => {
    Navigation.push(componentId, {
      component: {
        name: 'CameraEvents',
        passProps: {
          cameraNames: [cameraName],
        },
      },
    });
  };

  const showCameraPreview = () => {
    Navigation.showModal({
      component: {
        name: 'CameraPreview',
        passProps: {
          cameraName,
        },
        options: {
          layout: {
            orientation: [
              lockLandscapePlaybackOrientation ? 'sensorLandscape' : 'sensor',
            ],
          },
        },
      },
    });
  };

  const showCameraEventsWithLabel = (label: string) => {
    dispatch(setFiltersLabels([label]));
    dispatch(setFiltersZones([]));
    showCameraEvents();
  };

  const onPreviewLoad = () => {
    if (!active || !frame) {
      return;
    }
    if (liveView) {
      frame.refresh();
    }
    if (frame.width > 0 && frame.height > 0) {
      const proportion = frame.height / frame.width;
      const newHeight =
        (Dimensions.get('window').width * proportion) / numColumns;
      setCameraHeight(newHeight);
      if (newHeight !== previewHeight) {
        dispatch(setCameraPreviewHeight(newHeight));
      }
    }
  };

  const onImagePreviewPress = () => {
    switch (actionWhenPressed) {
      case 'events':
        return showCameraEvents();
      case 'preview':
        return showCameraPreview();
    }
  };

  const styles = useMemo(() => stylesFn(numColumns), [numColumns]);

  return (
    <View
      style={{
        width: `${100 / numColumns}%`,
      }}>
      <Carousel initialPage={1}>
        <LastEvent
          height={cameraHeight}
          event={lastEvent}
          onPress={showCameraEvents}
        />
        <ImagePreview
          height={cameraHeight}
          imageUrl={frame?.uri}
          onPress={onImagePreviewPress}
          onPreviewLoad={onPreviewLoad}
        />
        <CameraLabels
          height={cameraHeight}
          onLabelPress={showCameraEventsWithLabel}
        />
      </Carousel>
      <Text style={[styles.cameraTileTitle]}>{cameraName}</Text>
    </View>
  );
};
