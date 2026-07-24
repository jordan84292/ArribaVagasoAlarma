import React, {useEffect, useRef, useState} from 'react';
import {
  Alert,
  View,
  Text,
  StyleSheet,
  TextInput,
  Button,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import {Picker} from '@react-native-picker/picker';
import {pick, keepLocalCopy, types} from '@react-native-documents/picker';
import Sound from 'react-native-sound';
import {v4 as uuidv4} from 'uuid';
import type {Alarm, Weekday} from '../types/Alarm';
import {loadAlarms, saveAlarm, deleteAlarm, ConflictError} from '../storage/alarmStore';
import {
  scheduleAlarm,
  cancelAlarm,
  ensureExactAlarmPermission,
  ExactAlarmPermissionError,
} from '../alarms/scheduler';
import {to12Hour, to24Hour, isCurrentlyNight} from '../utils/time';
import {getDayNightTheme} from '../theme/dayNightTheme';
import SkyIllustration from '../components/SkyIllustration';

const ALL_DAYS: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const WEEKDAYS: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri'];
const PREVIEW_SECONDS = 5;
const HOURS_12 = Array.from({length: 12}, (_, i) => i + 1); // 1..12
const MINUTES = Array.from({length: 60}, (_, i) => i); // 0..59

// audioUri is an internal file:// path once picked (see pickAudio) — showing
// it raw looks like a debug log, so this pulls out just the file name.
function audioFileName(uri: string): string {
  const decoded = decodeURIComponent(uri);
  return decoded.substring(decoded.lastIndexOf('/') + 1);
}

const DAY_LABEL: Record<Weekday, string> = {
  mon: 'Lun',
  tue: 'Mar',
  wed: 'Mié',
  thu: 'Jue',
  fri: 'Vie',
  sat: 'Sáb',
  sun: 'Dom',
};

export default function AlarmFormScreen({navigation, route}: any) {
  const alarmId: string | undefined = route.params?.alarmId;
  const [existing, setExisting] = useState<Alarm | undefined>(undefined);
  const [time, setTime] = useState('07:00');
  const [days, setDays] = useState<Weekday[]>([]);
  const [enabled, setEnabled] = useState(true);
  const [audioUri, setAudioUri] = useState('');
  const [stepGoal, setStepGoal] = useState('50');
  const [error, setError] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const previewSoundRef = useRef<Sound | null>(null);
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!alarmId) return;
    loadAlarms().then(alarms => {
      const found = alarms.find(a => a.id === alarmId);
      if (!found) return;
      setExisting(found);
      setTime(found.time);
      setDays(found.days);
      setEnabled(found.enabled);
      setAudioUri(found.audioUri);
      setStepGoal(String(found.stepGoal));
    });
  }, [alarmId]);

  const {hour12, minute, period} = to12Hour(time);

  function setHour12(h: number) {
    setTime(to24Hour(h, minute, period));
  }
  function setMinute(m: number) {
    setTime(to24Hour(hour12, m, period));
  }
  function setPeriod(p: 'AM' | 'PM') {
    setTime(to24Hour(hour12, minute, p));
  }

  function toggleDay(day: Weekday) {
    setDays(prev => (prev.includes(day) ? prev.filter(d => d !== day) : [...prev, day]));
  }

  function selectAllDays() {
    setDays(prev => (prev.length === ALL_DAYS.length ? [] : ALL_DAYS));
  }

  function selectWeekdays() {
    setDays(prev =>
      WEEKDAYS.every(d => prev.includes(d)) && prev.length === WEEKDAYS.length ? [] : WEEKDAYS,
    );
  }

  function stopPreview() {
    if (previewTimerRef.current) {
      clearTimeout(previewTimerRef.current);
      previewTimerRef.current = null;
    }
    previewSoundRef.current?.stop();
    previewSoundRef.current?.release();
    previewSoundRef.current = null;
    setPreviewing(false);
  }

  function playPreview() {
    if (previewing) {
      stopPreview();
      return;
    }
    const source = audioUri || 'default_alarm.mp3';
    const sound = new Sound(source, audioUri ? '' : Sound.MAIN_BUNDLE, soundError => {
      if (soundError) {
        setError('No se pudo reproducir ese sonido.');
        return;
      }
      sound.play();
    });
    previewSoundRef.current = sound;
    setPreviewing(true);
    previewTimerRef.current = setTimeout(stopPreview, PREVIEW_SECONDS * 1000);
  }

  useEffect(() => stopPreview, []);

  async function pickAudio() {
    try {
      const [result] = await pick({type: [types.audio]});
      // pick() returns a content:// uri that (a) react-native-sound's Android
      // player has no handling for at all — it only recognizes raw resource
      // names, http(s), asset:/ and file:/ — and (b) isn't eligible for
      // persistable permission in this picker mode anyway, so it can stop
      // resolving after a reboot even if playback did work. Copying it into
      // the app's own storage up front sidesteps both: the alarm always
      // plays from a private file:// path it fully owns.
      const [copy] = await keepLocalCopy({
        files: [{uri: result.uri, fileName: result.name ?? `alarm_${Date.now()}.mp3`}],
        destination: 'documentDirectory',
      });
      if (copy.status === 'success') {
        setAudioUri(copy.localUri);
      } else {
        setError('No se pudo guardar ese archivo de audio, probá con otro.');
      }
    } catch {
      // user cancelled picker — no-op
    }
  }

  async function onSave() {
    setError(null);
    const alarm: Alarm = {
      id: existing?.id ?? uuidv4(),
      time,
      days,
      enabled,
      audioUri,
      stepGoal: Number(stepGoal),
    };
    try {
      await saveAlarm(alarm);
      if (enabled) {
        await scheduleAlarm(alarm);
      } else {
        await cancelAlarm(alarm.id);
      }
      navigation.goBack();
    } catch (e) {
      if (e instanceof ConflictError) {
        setError('Ya existe una alarma activa a esa hora en un día que se superpone');
      } else if (e instanceof ExactAlarmPermissionError) {
        // The alarm is already saved at this point — just not armed with
        // Android yet. Send the user to the permission screen; they can hit
        // Guardar again once it's granted and scheduleAlarm() will succeed.
        setError(
          'Activá "Alarmas y recordatorios" para Arriba Vagaso en Ajustes y volvé a guardar — sin ese permiso la alarma no suena.',
        );
        await ensureExactAlarmPermission();
      } else {
        throw e;
      }
    }
  }

  function onDelete() {
    if (!existing) return;
    Alert.alert('Eliminar alarma', '¿Seguro que querés eliminar esta alarma?', [
      {text: 'Cancelar', style: 'cancel'},
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: async () => {
          await deleteAlarm(existing.id);
          await cancelAlarm(existing.id);
          navigation.goBack();
        },
      },
    ]);
  }

  // Unlike the list (which follows the alarm being edited), this screen
  // follows the CURRENT wall clock — the user is looking at it right now.
  const night = isCurrentlyNight();
  const theme = getDayNightTheme(night);

  return (
    <ScrollView
      style={[styles.container, {backgroundColor: theme.bg}]}
      contentContainerStyle={styles.content}>
      <Text style={[styles.heading, {color: theme.text}]}>
        {existing ? 'Editar alarma' : 'Nueva alarma'}
      </Text>

      <View style={styles.illustrationWrap}>
        <SkyIllustration night={night} />
      </View>

      <Text style={[styles.label, {color: theme.subtext}]}>Hora</Text>
      <View style={[styles.timeCard, {backgroundColor: theme.card}]}>
        {/* Picker's own `style.color` paints the always-visible closed box,
            so it follows the theme. Picker.Item's `color` paints rows
            inside the dropdown popup, which Android always renders on a
            light system background — so those stay black on purpose,
            regardless of theme, or they'd be unreadable when open. */}
        <Picker
          style={[styles.timePicker, {color: theme.text}]}
          selectedValue={hour12}
          onValueChange={setHour12}>
          {HOURS_12.map(h => (
            <Picker.Item key={h} label={String(h)} value={h} color="#000000" />
          ))}
        </Picker>
        <Picker
          style={[styles.timePicker, {color: theme.text}]}
          selectedValue={minute}
          onValueChange={setMinute}>
          {MINUTES.map(m => (
            <Picker.Item key={m} label={String(m).padStart(2, '0')} value={m} color="#000000" />
          ))}
        </Picker>
        <Picker
          style={[styles.timePicker, {color: theme.text}]}
          selectedValue={period}
          onValueChange={setPeriod}>
          <Picker.Item label="AM" value="AM" color="#000000" />
          <Picker.Item label="PM" value="PM" color="#000000" />
        </Picker>
      </View>

      <Text style={[styles.label, {color: theme.subtext}]}>Días</Text>
      <View style={styles.shortcutsRow}>
        <Text
          onPress={selectAllDays}
          style={[styles.shortcut, {borderColor: theme.accent, color: theme.text}]}>
          Todos los días
        </Text>
        <Text
          onPress={selectWeekdays}
          style={[styles.shortcut, {borderColor: theme.accent, color: theme.text}]}>
          Lunes a viernes
        </Text>
      </View>
      <View style={styles.daysRow}>
        {ALL_DAYS.map(day => (
          <Text
            key={day}
            onPress={() => toggleDay(day)}
            style={[
              styles.day,
              {borderColor: theme.accent, color: theme.text},
              days.includes(day) && [styles.daySelected, {backgroundColor: theme.accent}],
            ]}>
            {DAY_LABEL[day]}
          </Text>
        ))}
      </View>

      <Text style={[styles.label, {color: theme.subtext}]}>Meta de pasos</Text>
      <TextInput
        style={[styles.input, {backgroundColor: theme.card, color: theme.text}]}
        keyboardType="numeric"
        value={stepGoal}
        onChangeText={setStepGoal}
      />

      <Text style={[styles.label, {color: theme.subtext}]}>Sonido</Text>
      <View style={styles.soundRow}>
        <TouchableOpacity
          style={[styles.soundButton, {backgroundColor: theme.accent}]}
          onPress={pickAudio}>
          <Text style={styles.soundButtonText}>Elegir mp3</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.soundButton, {backgroundColor: theme.accent}]}
          onPress={playPreview}>
          {/* Explicit width directly on the Text, not just minWidth on the
              parent — a generous minWidth on the container alone still left
              "Probar" clipped to "Proba" on this device (same auto-measured-
              intrinsic-width bug as the other explicit-width workarounds in
              this codebase; the container being wide enough doesn't help if
              the Text's own box is what's mismeasured). */}
          <Text style={[styles.soundButtonText, styles.previewButtonText]}>
            {previewing ? 'Detener' : 'Probar'}
          </Text>
        </TouchableOpacity>
      </View>
      {audioUri ? (
        <Text style={[styles.audioPath, {color: theme.subtext}]}>
          Sonido elegido: {audioFileName(audioUri)}
        </Text>
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <View style={styles.buttonRow}>
        <Button title="Guardar" color={theme.accent} onPress={onSave} />
      </View>
      {existing ? (
        <View style={styles.buttonRow}>
          <Button title="Eliminar" color="red" onPress={onDelete} />
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1},
  content: {padding: 20, paddingTop: 56},
  // Explicit width sidesteps an Android bold-text width-measurement bug on
  // the test device (see AlarmListScreen.tsx `title` for the full writeup).
  heading: {fontSize: 24, fontWeight: 'bold', marginBottom: 8, width: 260},
  illustrationWrap: {height: 140, borderRadius: 20, overflow: 'hidden', marginBottom: 8},
  label: {fontSize: 16, fontWeight: '600', marginTop: 16},
  timeCard: {flexDirection: 'row', marginTop: 4, borderRadius: 12, paddingHorizontal: 4},
  input: {borderRadius: 8, padding: 10, marginTop: 4, fontSize: 16},
  timePicker: {flex: 1},
  shortcutsRow: {flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8},
  // minWidth generously oversized on purpose (same fix as `day` below) —
  // this device's auto-measurement undercounts intrinsic text width, so a
  // tight-fitting box clips real content instead of just wasting space.
  shortcut: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    minWidth: 160,
    textAlign: 'center',
    borderWidth: 1,
    borderRadius: 8,
    fontSize: 13,
  },
  daysRow: {flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8},
  // No overflow:'hidden' here on purpose — combined with a box sized purely
  // from auto-measured text, it was clipping the accent marks on "Mié" and
  // "Sáb". minWidth generously oversized (44 still clipped "Lun"/"Dom") so
  // every label gets real room instead of the measured-too-tight minimum.
  day: {padding: 10, minWidth: 60, textAlign: 'center', borderWidth: 1, borderRadius: 8},
  daySelected: {color: '#fff', borderColor: 'transparent'},
  soundRow: {flexDirection: 'row', flexWrap: 'wrap', gap: 12},
  soundButton: {paddingVertical: 10, paddingHorizontal: 16, minWidth: 110, borderRadius: 8, alignItems: 'center'},
  soundButtonText: {color: '#fff', fontWeight: '600', fontSize: 15},
  previewButtonText: {width: 80, textAlign: 'center'},
  audioPath: {marginTop: 6, fontSize: 12},
  error: {color: 'red', marginTop: 12},
  buttonRow: {marginTop: 16},
});
