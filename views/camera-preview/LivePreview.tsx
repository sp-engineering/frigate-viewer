import React, {FC} from 'react';
import type {PropsWithChildren} from 'react';
import {ImageStyle, View} from 'react-native';
import {authorizationHeader} from '../../helpers/rest';
import {useCameraFrame} from './useCameraFrame';
import {ZoomableImage} from '../../components/ZoomableImage';
import {useStyles} from '../../helpers/colors';

type LivePreviewProps = PropsWithChildren<{
  cameraName: string;
  active: boolean;
}>;

export const LivePreview: FC<LivePreviewProps> = ({cameraName, active}) => {
  const styles = useStyles(() => ({
    image: {
      width: '100%',
      height: '100%',
    },
  }));

  const frame = useCameraFrame(cameraName, active);

  return (
    <View>
      {frame && (
        <ZoomableImage
          source={{
            uri: frame.uri,
            headers: authorizationHeader(frame.server),
          }}
          style={styles.image as ImageStyle}
          fadeDuration={0}
          resizeMode="contain"
          resizeMethod="scale"
          onLoad={frame.refresh}
        />
      )}
    </View>
  );
};
