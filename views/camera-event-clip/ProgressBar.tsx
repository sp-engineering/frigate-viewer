import {IconOutline} from '@ant-design/icons-react-native';
import React, {FC, useCallback, useMemo} from 'react';
import {DimensionValue, Text, View} from 'react-native';
import {formatVideoTime} from '../../helpers/locale';
import {
  Gesture,
  GestureDetector,
  TouchableHighlight,
} from 'react-native-gesture-handler';
import Animated, {
  clamp,
  measure,
  runOnJS,
  useAnimatedRef,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import {useTheme, useStyles} from '../../helpers/colors';

interface IProgressBarProps {
  paused: boolean;
  currentTime: number;
  duration: number;
  onPausePress?: (paused: boolean) => void;
  onSeek?: (pos: number) => void;
}

export const ProgressBar: FC<IProgressBarProps> = ({
  paused,
  currentTime,
  duration,
  onPausePress,
  onSeek,
}) => {
  const styles = useStyles(({theme}) => ({
    playerBar: {
      position: 'absolute',
      left: 0,
      bottom: 0,
      width: '100%',
      padding: 1,
      backgroundColor: theme.overlay,
      flexDirection: 'row',
      alignItems: 'center',
    },
    playerBarText: {
      fontSize: 10,
      fontWeight: '600',
      color: theme.text,
    },
    playerProgressBar: {
      flex: 1,
      marginHorizontal: 8,
    },
    playerProgressBarTrack: {
      height: 3,
      borderColor: theme.text,
      borderBottomWidth: 1,
    },
    playerProgressBarProgress: {
      backgroundColor: theme.text,
      height: '100%',
    },
    playerProgressBarBall: {
      position: 'absolute',
      top: -2,
      left: -4,
      width: 7,
      height: 7,
      backgroundColor: theme.text,
    },
  }));
  const theme = useTheme();

  const ballPos = useSharedValue<number | undefined>(undefined);
  const trackRef = useAnimatedRef();
  const wasPaused = useSharedValue(false);

  const animatedBall = useAnimatedStyle(() => ({
    display: ballPos.value !== undefined ? 'flex' : 'none',
    transform: [{translateX: ballPos.value || 0}],
  }));

  const currentTimeStr = useMemo(
    () => formatVideoTime(currentTime),
    [currentTime],
  );

  const durationStr = useMemo(() => formatVideoTime(duration), [duration]);

  const fraction = duration > 0 ? currentTime / duration : 0;
  const percentage = `${Math.min(1, Math.max(0, fraction)) * 100}%`;

  const togglePause = useCallback(() => {
    onPausePress?.(!paused);
  }, [onPausePress, paused]);

  const seek = useCallback(
    (seekPos: number) => {
      if (duration > 0) {
        onSeek?.(seekPos * duration);
      }
    },
    [duration, onSeek],
  );

  const tapGesture = Gesture.Manual()
    .hitSlop({top: 26, bottom: 6})
    .onTouchesDown((event, manager) => {
      manager.activate();
      const trackMeasurements = measure(trackRef);
      if (trackMeasurements && trackMeasurements.width > 0) {
        ballPos.value = clamp(
          event.allTouches[0].x,
          0,
          trackMeasurements.width,
        );
        wasPaused.value = paused;
        if (!paused && onPausePress) {
          runOnJS(onPausePress)(true);
        }
        runOnJS(seek)(ballPos.value / trackMeasurements.width);
      }
    })
    .onTouchesMove(event => {
      const trackMeasurements = measure(trackRef);
      if (
        trackMeasurements &&
        trackMeasurements.width > 0 &&
        ballPos.value !== undefined
      ) {
        ballPos.value = clamp(
          event.allTouches[0].x,
          0,
          trackMeasurements.width,
        );
        runOnJS(seek)(ballPos.value / trackMeasurements.width);
      }
    })
    .onTouchesUp((event, manager) => {
      if (event.numberOfTouches === 0) {
        manager.end();
      }
    })
    .onFinalize(() => {
      if (ballPos.value !== undefined && onPausePress) {
        runOnJS(onPausePress)(wasPaused.value);
      }
      ballPos.value = undefined;
    });

  return (
    <View style={[styles.playerBar]}>
      <TouchableHighlight onPress={togglePause}>
        <IconOutline
          name={paused ? 'caret-right' : 'pause'}
          color={theme.text}
        />
      </TouchableHighlight>
      <Text style={[styles.playerBarText]}>{currentTimeStr}</Text>
      <GestureDetector gesture={tapGesture}>
        <View style={[styles.playerProgressBar]}>
          <Animated.View style={styles.playerProgressBarTrack} ref={trackRef}>
            <View
              style={[
                styles.playerProgressBarProgress,
                {width: percentage as DimensionValue},
              ]}
            />
            <Animated.View
              style={[styles.playerProgressBarBall, animatedBall]}
            />
          </Animated.View>
        </View>
      </GestureDetector>
      <Text style={[styles.playerBarText]}>{durationStr}</Text>
    </View>
  );
};
