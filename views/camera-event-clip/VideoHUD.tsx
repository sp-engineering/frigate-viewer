import {IconOutline} from '@ant-design/icons-react-native';
import React, {FC, useCallback, useMemo, useRef, useState} from 'react';
import Animated, {
  LightSpeedInLeft,
  LightSpeedInRight,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {StyleSheet, Text, View, ViewProps} from 'react-native';
import {Gesture, GestureDetector} from 'react-native-gesture-handler';
import {formatVideoTime} from '../../helpers/locale';

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    height: '100%',
  },
  hud: {
    position: 'absolute',
    width: '100%',
    height: '100%',
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  left: {},
  center: {},
  right: {},
  icon: {
    textShadowRadius: 20,
  },
  bigText: {
    fontSize: 60,
    color: 'white',
    textShadowRadius: 20,
  },
});

interface IVideoHUDProps extends ViewProps {
  paused: boolean;
  currentTime?: number;
  duration?: number;
  onPaused?: (paused: boolean) => void;
  onSeek?: (pos: number) => void;
}

const Baunce = () => {
  'worklet';
  return {
    initialValues: {
      opacity: 0,
      transform: [{scale: 0}],
    },
    animations: {
      opacity: withSequence(withTiming(1), withDelay(500, withTiming(0))),
      transform: [{scale: withSpring(1)}],
    },
  };
};

const BackwardIcon: FC = () => (
  <Animated.View entering={LightSpeedInRight}>
    <IconOutline style={styles.icon} name="backward" color="white" size={80} />
  </Animated.View>
);

const ForwardIcon: FC = () => (
  <Animated.View entering={LightSpeedInLeft}>
    <IconOutline style={styles.icon} name="forward" color="white" size={80} />
  </Animated.View>
);

const PauseIcon: FC = () => (
  <Animated.View entering={Baunce}>
    <IconOutline style={styles.icon} name="pause" color="white" size={80} />
  </Animated.View>
);

const PlayIcon: FC = () => (
  <Animated.View entering={Baunce}>
    <IconOutline
      style={styles.icon}
      name="caret-right"
      color="white"
      size={80}
    />
  </Animated.View>
);

export const VideoHUD: FC<IVideoHUDProps> = ({
  paused,
  currentTime,
  duration,
  onPaused,
  onSeek,
  children,
}) => {
  const [seekTime, setSeekTime] = useState<number>();

  const wasPaused = useRef(false);
  const target = useRef<number>();

  const togglePlay = useCallback(() => {
    onPaused?.(!paused);
  }, [paused, onPaused]);

  const tapGesture = Gesture.Tap().runOnJS(true).onEnd(togglePlay);

  const longPressGesture = Gesture.Pan()
    .runOnJS(true)
    .enabled(currentTime !== undefined && (duration ?? 0) > 0)
    .minDistance(50)
    .onStart(() => {
      wasPaused.current = paused;
      onPaused?.(true);
    })
    .onUpdate(event => {
      if (currentTime !== undefined && duration !== undefined && duration > 0) {
        const position = currentTime / duration + event.translationX / 200;
        target.current = Math.max(0, Math.min(1, position)) * duration;
        setSeekTime(target.current);
      }
    })
    .onEnd((_, success) => {
      if (success && target.current !== undefined) {
        onSeek?.(target.current);
      }
      onPaused?.(wasPaused.current);
      target.current = undefined;
      setSeekTime(undefined);
    });

  const formattedSeekTime = useMemo(
    () =>
      seekTime !== undefined &&
      duration !== undefined &&
      currentTime !== undefined
        ? `${seekTime > currentTime ? '+' : ''}${formatVideoTime(
            seekTime - currentTime,
          )}`
        : undefined,
    [seekTime, duration, currentTime],
  );

  const direction = useMemo(
    () =>
      seekTime !== undefined && currentTime !== undefined
        ? seekTime < currentTime
          ? -1
          : 1
        : 0,
    [seekTime, currentTime],
  );

  const gestures = Gesture.Exclusive(longPressGesture, tapGesture);

  return (
    <GestureDetector gesture={gestures}>
      <View style={styles.wrapper}>
        {children}
        <View style={styles.hud}>
          <View style={styles.left}>
            {direction === -1 ? <BackwardIcon /> : <></>}
          </View>
          <View style={styles.center}>
            {formattedSeekTime ? (
              <Text style={styles.bigText}>{formattedSeekTime}</Text>
            ) : (
              <View>{paused ? <PlayIcon /> : <PauseIcon />}</View>
            )}
          </View>
          <View style={styles.right}>
            {direction === 1 ? <ForwardIcon /> : <></>}
          </View>
        </View>
      </View>
    </GestureDetector>
  );
};
