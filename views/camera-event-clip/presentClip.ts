import {Platform} from 'react-native';
import {Navigation} from 'react-native-navigation';
import type {ICameraEvent} from '../camera-events/CameraEvent';

export async function presentClip(event: ICameraEvent, lockLandscape: boolean) {
  const ios = Platform.OS === 'ios';
  const modalId = await Navigation.showModal({
    component: {
      name: 'CameraEventClip',
      passProps: {event, appeared: !ios},
      options: {
        // Mount the loading view before the presentation callback updates its
        // props, even on the first cold start.
        animations: ios
          ? {showModal: {enter: {waitForRender: true}}}
          : undefined,
        layout: {
          orientation: ios
            ? lockLandscape
              ? ['landscape']
              : ['portrait', 'landscape']
            : [lockLandscape ? 'sensorLandscape' : 'sensor'],
        },
      },
    },
  });
  if (ios) {
    Navigation.updateProps(modalId, {event, appeared: true});
  }
  return modalId;
}
