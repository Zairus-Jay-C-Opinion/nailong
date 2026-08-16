import { useState } from 'react';
import { View, Text, Pressable, Platform, Modal } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import DateTimePicker from '@react-native-community/datetimepicker';
import GlassCard from './GlassCard';
import { useCycle } from '../store/CycleContext';
import { personalize } from '../lib/voice';

// Shown when the expected period date has passed with nothing logged.
//
// The whole point: the app CANNOT tell "her period is genuinely late" apart from
// "it arrived and she forgot to log it" — the stored data is identical either
// way. So this never states lateness as a fact. It asks, and gives her a one-tap
// way to backfill the real date, which is what actually repairs the prediction.
export default function LatePeriodPrompt() {
  const insets = useSafeAreaInsets();
  const { predictions, logPeriodStart, username, latePromptDismissed, setLatePromptDismissed } = useCycle();

  const [showPicker, setShowPicker] = useState(false);
  const [pickedDate, setPickedDate] = useState(null);

  if (!predictions?.isLate) return null;

  // Dismissals are remembered per expected date, so saying "not yet" quiets this
  // cycle only — the next missed period asks again instead of staying silent.
  const dismissKey = new Date(predictions.expectedPeriod).toDateString();
  if (latePromptDismissed === dismissKey) return null;

  const today = new Date();
  const expected = new Date(predictions.expectedPeriod);
  const { daysLate } = predictions;
  const expectedLabel = expected.toLocaleDateString('en-PH', { weekday: 'short', month: 'long', day: 'numeric' });

  function openPicker() {
    setPickedDate(expected > today ? today : expected); // default to the expected day
    setShowPicker(true);
  }

  function confirm(date) {
    logPeriodStart(date);
    setShowPicker(false);
    setPickedDate(null);
  }

  function onPickerChange(event, date) {
    if (Platform.OS === 'android') {
      setShowPicker(false);
      if (event.type === 'set' && date) confirm(date);
      return;
    }
    if (date) setPickedDate(date); // iOS: keep the sheet open until "Done"
  }

  return (
    <>
      <GlassCard className="p-4 mb-3">
        <Text className="text-[10px] font-bold tracking-wide" style={{ color: '#FF6B8A' }}>
          PERIOD EXPECTED {expectedLabel.toUpperCase()}
        </Text>
        <Text className="text-ink font-semibold mt-1.5 text-base">
          {daysLate === 1 ? 'That was yesterday' : `That was ${daysLate} days ago`} — did it start?
        </Text>
        <Text className="text-ink/55 text-[12px] mt-1 leading-4">
          {personalize(
            'If it came already, tell Nailong the date, Mom — the calendar will fix itself.',
            username
          )}
        </Text>

        <View className="flex-row gap-2 mt-3">
          <Pressable onPress={openPicker} className="flex-1 active:opacity-80">
            <View className="rounded-2xl py-3 items-center" style={{ backgroundColor: '#FF6B8A' }}>
              <Text className="text-white font-bold text-sm">Yes, log the date</Text>
            </View>
          </Pressable>
          <Pressable onPress={() => setLatePromptDismissed(dismissKey)} className="flex-1 active:opacity-80">
            <View className="rounded-2xl py-3 items-center bg-white/60 border border-white/70">
              <Text className="text-ink font-bold text-sm">Not yet</Text>
            </View>
          </Pressable>
        </View>
      </GlassCard>

      {/* Android: native dialog pops up imperatively. */}
      {showPicker && Platform.OS === 'android' && (
        <DateTimePicker
          value={pickedDate || expected}
          mode="date"
          display="default"
          maximumDate={today}
          onChange={onPickerChange}
        />
      )}

      {/* iOS: calendar in a bottom-sheet popup. */}
      {Platform.OS === 'ios' && (
        <Modal visible={showPicker} transparent animationType="slide" onRequestClose={() => setShowPicker(false)}>
          <Pressable
            className="flex-1 justify-end"
            style={{ backgroundColor: 'rgba(0,0,0,0.3)' }}
            onPress={() => setShowPicker(false)}
          >
            <Pressable
              onPress={() => {}}
              style={{
                backgroundColor: '#FFFDF5',
                borderTopLeftRadius: 24,
                borderTopRightRadius: 24,
                padding: 16,
                paddingBottom: insets.bottom + 16,
              }}
            >
              <Text className="text-ink font-bold text-center mb-1">When did it actually start?</Text>
              <DateTimePicker
                value={pickedDate || expected}
                mode="date"
                display="inline"
                themeVariant="light"
                accentColor="#FF6B8A"
                maximumDate={today}
                onChange={onPickerChange}
                style={{ height: 360, alignSelf: 'stretch' }}
              />
              <Pressable
                onPress={() => confirm(pickedDate || expected)}
                className="rounded-2xl py-3 items-center mt-2"
                style={{ backgroundColor: '#FF6B8A' }}
              >
                <Text className="text-white font-bold">Save this date</Text>
              </Pressable>
            </Pressable>
          </Pressable>
        </Modal>
      )}
    </>
  );
}
