// Cross-device push notifications (Expo Push).
//
// Local notifications (lib/notifications.js) only ever fire on the phone that
// scheduled them, so they can't tell Dad that Mom added a photo. This module
// handles the other half: every install registers an Expo push token in the
// shared `push_tokens` Supabase table, and any phone can then ask the backend to
// push to all the OTHER registered devices.
//
// Requires a real build — Expo Go cannot receive push on Android, and the token
// call needs the EAS projectId from app.json.
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase, SUPABASE_CONFIGURED } from './supabase';
import { pushToDevices } from './api';
import { ensureNotificationPermission } from './notifications';

const DEVICE_ID_KEY = 'nailong:deviceId:v1';

/**
 * Stable per-install id. Used to exclude the uploader from their own push —
 * push tokens can rotate, so we key "who am I" off this instead of the token.
 */
export async function getDeviceId() {
  let id = await AsyncStorage.getItem(DEVICE_ID_KEY);
  if (!id) {
    id = `${Platform.OS}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    await AsyncStorage.setItem(DEVICE_ID_KEY, id);
  }
  return id;
}

/**
 * Register this device for push. Safe to call on every launch — it upserts, so
 * a rotated token or a changed username just overwrites the existing row.
 *
 * @param username  who to credit as the sender
 * @param prompt    true asks for notification permission if it isn't granted
 *                  yet; false stays silent (used on launch, so the permission
 *                  dialog appears in context when she opens the album instead)
 * @returns the Expo push token, or null if unavailable (simulator, denied, Expo Go)
 */
export async function registerForPush(username, { prompt = true } = {}) {
  if (!SUPABASE_CONFIGURED) return null;

  try {
    const granted = prompt
      ? await ensureNotificationPermission()
      : (await Notifications.getPermissionsAsync()).granted;
    if (!granted) return null;

    if (Platform.OS === 'android') {
      // Android needs a channel before it will display anything.
      await Notifications.setNotificationChannelAsync('album', {
        name: 'Album',
        importance: Notifications.AndroidImportance.HIGH,
      });
    }

    const projectId =
      Constants?.expoConfig?.extra?.eas?.projectId ?? Constants?.easConfig?.projectId;
    if (!projectId) return null;

    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    if (!token) return null;

    const deviceId = await getDeviceId();
    await supabase.from('push_tokens').upsert(
      { device_id: deviceId, token, owner: username || null, updated_at: new Date().toISOString() },
      { onConflict: 'device_id' }
    );
    return token;
  } catch (e) {
    // No push in Expo Go / simulator / offline — the app works fine without it.
    return null;
  }
}

/**
 * Push a notification to every registered device EXCEPT this one.
 * Fire-and-forget: never let a failed push break the action that triggered it.
 */
export async function notifyOtherDevices({ title, body, data }) {
  if (!SUPABASE_CONFIGURED) return { sent: 0 };

  try {
    const deviceId = await getDeviceId();
    const { data: rows, error } = await supabase.from('push_tokens').select('token, device_id');
    if (error || !rows) return { sent: 0 };

    const tokens = rows
      .filter((r) => r.device_id !== deviceId && r.token) // don't notify yourself
      .map((r) => r.token);
    if (!tokens.length) return { sent: 0 };

    await pushToDevices({ tokens, title, body, data });
    return { sent: tokens.length };
  } catch (e) {
    return { sent: 0 };
  }
}
