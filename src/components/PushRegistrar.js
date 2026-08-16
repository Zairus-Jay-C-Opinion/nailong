import { useEffect, useRef } from 'react';
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { useCycle } from '../store/CycleContext';
import { registerForPush } from '../lib/push';

// Keeps this device's push token registered, and opens the album when she taps
// a "new photo" notification. Renders nothing.
export default function PushRegistrar() {
  const router = useRouter();
  const { username, hydrated } = useCycle();
  const responded = useRef(false);

  // Refresh the stored token on launch. `prompt: false` keeps this silent — the
  // permission dialog is asked for in context when the album is first opened.
  useEffect(() => {
    if (!hydrated) return;
    registerForPush(username, { prompt: false });
  }, [hydrated, username]);

  useEffect(() => {
    // Cold start: the app was launched BY tapping the notification.
    Notifications.getLastNotificationResponseAsync().then((response) => {
      if (responded.current) return;
      if (response?.notification?.request?.content?.data?.screen === 'album') {
        responded.current = true;
        router.push('/album');
      }
    });

    // Warm start: tapped while the app was already running.
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      if (response?.notification?.request?.content?.data?.screen === 'album') {
        router.push('/album');
      }
    });
    return () => sub.remove();
  }, [router]);

  return null;
}
