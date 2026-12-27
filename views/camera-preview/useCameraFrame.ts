import {useEffect, useState} from 'react';
import {Image} from 'react-native';
import {authorizationHeader, buildServerApiUrl} from '../../helpers/rest';
import {
  selectCamerasRefreshFrequency,
  selectServer,
  Server,
} from '../../store/settings';
import {useAppSelector} from '../../store/store';

interface Frame {
  server: Server;
  cameraName: string;
  uri: string;
  width: number;
  height: number;
  refresh: () => void;
}

export function useCameraFrame(cameraName: string, active: boolean) {
  const server = useAppSelector(selectServer);
  const frequency = useAppSelector(selectCamerasRefreshFrequency);
  const [frame, setFrame] = useState<Frame>();

  useEffect(() => {
    const base = buildServerApiUrl(server);
    if (!active || !base) {
      return;
    }
    let current = true;
    let pending = false;
    const refresh = () => {
      // Both the live image's onLoad and the refresh timer can call this.
      if (!current || pending) {
        return;
      }
      pending = true;
      const uri = `${base}/${cameraName}/latest.jpg?bbox=1&ts=${new Date().toISOString()}`;
      Image.getSizeWithHeaders(
        uri,
        authorizationHeader(server),
        (width, height) => {
          pending = false;
          if (current) {
            setFrame({server, cameraName, uri, width, height, refresh});
          }
        },
        () => {
          pending = false;
        },
      );
    };
    refresh();
    const timer = setInterval(refresh, frequency * 1000);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [active, cameraName, server, frequency]);

  return frame?.server === server && frame.cameraName === cameraName
    ? frame
    : undefined;
}
