import React from 'react';
import {NavigationFunctionComponent} from 'react-native-navigation';
import {useStyles} from '../../helpers/colors';
import {usePreviewActive} from './usePreviewActive';
import {LivePreview} from './LivePreview';
import {View} from 'react-native-ui-lib';

interface CameraPreviewProps {
  cameraName: string;
}

export const CameraPreview: NavigationFunctionComponent<CameraPreviewProps> = ({
  cameraName,
  componentId,
}) => {
  const active = usePreviewActive(componentId);
  const styles = useStyles(({theme}) => ({
    wrapper: {
      backgroundColor: theme.background,
    },
  }));

  return (
    <View style={styles.wrapper}>
      <LivePreview cameraName={cameraName} active={active} />
    </View>
  );
};
