import React, {
  FC,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Button,
  Platform,
  SafeAreaView,
  Text,
  View,
} from 'react-native';
import {Navigation, NavigationFunctionComponent} from 'react-native-navigation';
import {useIntl} from 'react-intl';
import VLCPlayer, {State} from '@lunarr/vlc-player';
import RNFetchBlob from 'rn-fetch-blob';
import crashlytics from '@react-native-firebase/crashlytics';
import {ZoomableView} from '../../components/ZoomableView';
import {selectServer} from '../../store/settings';
import {useAppSelector} from '../../store/store';
import {ProgressBar} from './ProgressBar';
import {VideoHUD} from './VideoHUD';
import {authorizationHeader, buildServerApiUrl} from '../../helpers/rest';
import Share from 'react-native-share';
import {clipFilename} from '../camera-events/eventHelpers';
import {ICameraEvent} from '../camera-events/CameraEvent';
import {messages} from '../camera-events/messages';
import {IconOutline} from '@ant-design/icons-react-native';
import {TouchableHighlight} from 'react-native-gesture-handler';
import {useTheme, useStyles} from '../../helpers/colors';
import {clipFile} from './clipFile';

interface ICameraEventClipProps {
  event: ICameraEvent;
  appeared: boolean;
}

interface IVideoPlayerProps {
  path: string;
  onReady: () => void;
  onError: () => void;
}

const ios = Platform.OS === 'ios';
// Let VLC send Ended instead of pausing on the last frame.
const initOptions = ios ? ['--no-color', '--verbose=0'] : undefined;

const VideoPlayer: FC<IVideoPlayerProps> = ({path, onReady, onError}) => {
  const styles = useStyles(() => ({
    player: {
      width: '100%',
      height: '100%',
    },
  }));

  const [paused, setPaused] = useState(false);
  const [progressInfo, setProgressInfo] = useState<State>();
  const player = useRef<VLCPlayer>(null);
  const stopped = useRef(false);
  const [laidOut, setLaidOut] = useState(!ios);
  // setSource attaches VLC to the native view immediately. Wait for the
  // player's own layout, not just the layout of its parent.
  const source = useMemo(() => (laidOut ? {uri: path} : {}), [laidOut, path]);

  const resumeIfStopped = useCallback(() => {
    if (player.current && stopped.current) {
      stopped.current = false;
      player.current.resume(true);
    }
  }, []);

  const onPaused = useCallback(
    (pause: boolean) => {
      if (!pause) {
        resumeIfStopped();
      }
      setPaused(pause);
    },
    [resumeIfStopped],
  );

  const onStopped = useCallback(() => {
    stopped.current = true;
    setPaused(true);
  }, []);

  const onStateChange = useCallback(
    ({type}: {type: string}) => {
      if (type === 'Playing') {
        onReady();
        stopped.current = false;
        setPaused(false);
      } else if (type === 'Paused') {
        onReady();
        setPaused(true);
      } else if (type === 'Stoped') {
        // The iOS bridge spells this differently from the JS wrapper.
        onStopped();
      }
    },
    [onReady, onStopped],
  );

  const onEnd = useCallback(() => {
    onReady();
    onStopped();
    setProgressInfo(info => info && {...info, currentTime: info.duration});
  }, [onReady, onStopped]);

  const seek = useCallback(
    (pos: number) => {
      const restarting = stopped.current;
      resumeIfStopped();
      player.current?.seek(pos);
      setProgressInfo(info => info && {...info, currentTime: pos});
      if (restarting) {
        // resume() autoplays even when the controls are still paused.
        player.current?.play(true);
      }
    },
    [resumeIfStopped],
  );

  const video = (
    <VideoHUD
      paused={paused}
      currentTime={progressInfo?.currentTime}
      duration={progressInfo?.duration}
      onPaused={onPaused}
      onSeek={seek}>
      <VLCPlayer
        ref={player}
        paused={paused}
        source={source}
        initOptions={initOptions}
        style={styles.player}
        onLayout={({nativeEvent: {layout}}) => {
          if (layout.width > 0 && layout.height > 0) {
            setLaidOut(true);
          }
        }}
        onProgress={info => {
          if (info.currentTime > 0) {
            onReady();
          }
          setProgressInfo(info);
        }}
        onVideoStateChange={onStateChange}
        onStopped={onStopped}
        onEnd={onEnd}
        onError={onError}
      />
    </VideoHUD>
  );

  return (
    <>
      {ios ? video : <ZoomableView style={styles.player}>{video}</ZoomableView>}
      {progressInfo && progressInfo.duration > 0 && (
        <ProgressBar
          paused={paused}
          currentTime={progressInfo.currentTime}
          duration={progressInfo.duration}
          onPausePress={onPaused}
          onSeek={seek}
        />
      )}
    </>
  );
};

export const CameraEventClip: NavigationFunctionComponent<
  ICameraEventClipProps
> = ({event, componentId, appeared}) => {
  const server = useAppSelector(selectServer);
  const {text: indicatorColor} = useTheme();
  const intl = useIntl();
  const styles = useStyles(({theme}) => ({
    wrapper: {flex: 1, backgroundColor: theme.background},
    center: {flex: 1, alignItems: 'center', justifyContent: 'center'},
    text: {color: theme.text, textAlign: 'center'},
    tools: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      flexDirection: 'row',
      justifyContent: 'space-between',
      padding: 10,
    },
    tool: {padding: 8, backgroundColor: '#00000080'},
  }));
  const [file, setFile] = useState<ReturnType<typeof clipFile>>();
  const [progress, setProgress] = useState<number>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const onReady = useCallback(() => setReady(true), []);

  // Bound the wait for modal presentation, layout and VLC startup. The
  // timeout no longer applies once playback starts or VLC reports a pause.
  useEffect(() => {
    if (file && !failed && !ready) {
      const timer = setTimeout(() => setFailed(true), 15000);
      return () => clearTimeout(timer);
    }
  }, [file, failed, ready]);

  useEffect(() => {
    let active = true;
    setFailed(false);
    setReady(false);
    setProgress(undefined);
    setFile(undefined);
    const url = `${buildServerApiUrl(server)}/events/${event.id}/clip.mp4`;
    // rn-fetch-blob defaults to Documents on iOS. Use a unique cache path
    // we can also remove if the download fails before returning a response.
    const token = Date.now() + '-' + Math.random().toString(36).slice(2);
    const cachePath = `${RNFetchBlob.fs.dirs.CacheDir}/clip-${token}.mp4`;
    const removeFile = () => {
      RNFetchBlob.fs.unlink(cachePath).catch(() => {});
    };

    let receivedBytes = 0;
    const timeout = () => {
      active = false;
      task.cancel();
      removeFile();
      setFailed(true);
    };
    let timer = setTimeout(timeout, 25000);
    const task = RNFetchBlob.config({path: cachePath})
      .fetch('GET', url, authorizationHeader(server))
      .progress((received, total) => {
        if (active && Number(received) > receivedBytes) {
          receivedBytes = Number(received);
          clearTimeout(timer);
          timer = setTimeout(timeout, 25000);
          if (total > 0) {
            setProgress(
              Math.min(100, Math.round((receivedBytes / total) * 100)),
            );
          }
        }
      });

    task
      .then(async response => {
        const {status, headers} = response.info();
        if (!active) {
          removeFile();
          return;
        }
        const contentType =
          headers?.['Content-Type'] || headers?.['content-type'];
        const downloaded = clipFile(response.path(), status, contentType);
        const stat = await RNFetchBlob.fs.stat(downloaded.path);
        if (!(Number(stat.size) > 0)) {
          throw new Error('Empty clip');
        }
        if (active) {
          clearTimeout(timer);
          active = false;
          setFile(downloaded);
        }
      })
      .catch(err => {
        clearTimeout(timer);
        removeFile();
        if (active) {
          active = false;
          setFailed(true);
          crashlytics().recordError(
            err instanceof Error ? err : new Error('Clip download failed'),
          );
        }
      });

    return () => {
      clearTimeout(timer);
      active = false;
      task.cancel();
      removeFile();
    };
  }, [event.id, server, attempt]);

  const share = () => {
    if (file) {
      Share.open({
        url: file.uri,
        filename: clipFilename(event),
        failOnCancel: false,
      }).catch(err => crashlytics().recordError(err));
    }
  };

  return (
    <SafeAreaView style={styles.wrapper}>
      <View style={styles.wrapper}>
        {failed ? (
          <View style={styles.center}>
            <Text style={styles.text}>
              {intl.formatMessage(messages['clip.error'])}
            </Text>
            <Button
              title={intl.formatMessage(messages['clip.retry'])}
              onPress={() => setAttempt(previous => previous + 1)}
            />
          </View>
        ) : file && (appeared || attempt > 0) ? (
          // An explicit Retry also confirms the modal is visible.
          <VideoPlayer
            path={file.path}
            onReady={onReady}
            onError={() => setFailed(true)}
          />
        ) : (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={indicatorColor} />
            {progress !== undefined && (
              <Text style={styles.text}>{progress}%</Text>
            )}
          </View>
        )}
        <View style={styles.tools} pointerEvents="box-none">
          {file && !failed ? (
            <TouchableHighlight style={styles.tool} onPress={share}>
              <IconOutline name="share-alt" color="white" size={20} />
            </TouchableHighlight>
          ) : (
            <View />
          )}
          {ios && (
            <TouchableHighlight
              style={styles.tool}
              onPress={() => Navigation.dismissModal(componentId)}>
              <IconOutline name="close" color="white" size={20} />
            </TouchableHighlight>
          )}
        </View>
      </View>
    </SafeAreaView>
  );
};
