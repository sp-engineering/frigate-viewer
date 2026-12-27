import {useEffect, useState} from 'react';
import {AppState} from 'react-native';
import {Navigation} from 'react-native-navigation';

export function usePreviewActive(componentId: string) {
  const [visible, setVisible] = useState(true);
  const [foreground, setForeground] = useState(
    () => !AppState.currentState || AppState.currentState === 'active',
  );

  useEffect(() => {
    const app = AppState.addEventListener('change', state =>
      setForeground(state === 'active'),
    );
    const screen = Navigation.events().registerComponentListener(
      {
        componentDidAppear: () => setVisible(true),
        componentDidDisappear: () => setVisible(false),
      },
      componentId,
    );
    return () => {
      app.remove();
      screen.remove();
    };
  }, [componentId]);

  return visible && foreground;
}
