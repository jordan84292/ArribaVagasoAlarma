import React, {useCallback, useState} from 'react';
import {View, Text, StyleSheet, FlatList, Switch, TouchableOpacity, Alert} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import type {Alarm} from '../types/Alarm';
import {loadAlarms, saveAlarm} from '../storage/alarmStore';
import {scheduleAlarm, cancelAlarm} from '../alarms/scheduler';
import * as AlarmScheduler from '../native/AlarmScheduler';
import {formatTime12, formatFiredAt, isNightHour, isCurrentlyNight} from '../utils/time';
import {getDayNightTheme} from '../theme/dayNightTheme';
import SkyIllustration from '../components/SkyIllustration';

const DAY_LABEL: Record<string, string> = {
  mon: 'Lun',
  tue: 'Mar',
  wed: 'Mié',
  thu: 'Jue',
  fri: 'Vie',
  sat: 'Sáb',
  sun: 'Dom',
};

function formatDays(days: Alarm['days']): string {
  if (days.length === 0) return 'Una vez';
  const all = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  const weekdays = ['mon', 'tue', 'wed', 'thu', 'fri'];
  const isEveryDay = all.every(d => days.includes(d as any));
  const isWeekdays =
    days.length === 5 && weekdays.every(d => days.includes(d as any));
  if (isEveryDay) return 'Todos los días';
  if (isWeekdays) return 'Lunes a Viernes';
  return days.map(d => DAY_LABEL[d]).join(', ');
}

export default function AlarmListScreen({navigation}: any) {
  const [alarms, setAlarms] = useState<Alarm[]>([]);
  const [lastFired, setLastFired] = useState<AlarmScheduler.LastFired | null>(null);

  const refresh = useCallback(() => {
    loadAlarms().then(setAlarms);
    // Self-service diagnostic: if an alarm is ever reported as silent again,
    // this tells the user (without needing adb) whether AlarmManager
    // actually fired it at all versus it never having gone off.
    AlarmScheduler.getLastFired().then(setLastFired);
  }, []);

  useFocusEffect(refresh);

  async function toggle(alarm: Alarm) {
    const updated = {...alarm, enabled: !alarm.enabled};
    await saveAlarm(updated);
    try {
      if (updated.enabled) {
        await scheduleAlarm(updated);
      } else {
        await cancelAlarm(updated.id);
      }
    } catch (e) {
      // scheduleAlarm/cancelAlarm failing here used to be an unhandled
      // promise rejection — the switch would flip in the UI while the
      // alarm silently stayed unarmed with nothing telling the user.
      Alert.alert(
        'No se pudo actualizar la alarma',
        'Puede que falte el permiso de "Alarmas y recordatorios" en Ajustes — abrí esta alarma y volvé a guardarla.',
      );
      console.warn('toggle: scheduleAlarm/cancelAlarm failed for', updated.id, e);
    }
    refresh();
  }

  const nextAlarm = alarms
    .filter(a => a.enabled)
    .sort((a, b) => a.time.localeCompare(b.time))[0];

  // Design follows the NEXT alarm's time of day, not the current wall clock —
  // matches design/reference-ui.jpg ("el diseño cambia según la hora de tu
  // próxima alarma"). Falls back to current time when there is no alarm set.
  const night = nextAlarm ? isNightHour(nextAlarm.time) : isCurrentlyNight();
  const theme = getDayNightTheme(night);

  return (
    <View style={[styles.container, {backgroundColor: theme.bg}]}>
      <View style={styles.content}>
        <View style={styles.header}>
          <Text style={[styles.title, {color: theme.text}]}>Alarma</Text>
          <TouchableOpacity
            style={[styles.addButton, {backgroundColor: theme.accent}]}
            onPress={() => navigation.navigate('AlarmForm')}>
            <Text style={styles.addButtonText}>+</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.illustrationWrap}>
          <SkyIllustration night={night} />
          {nextAlarm ? (
            <View style={styles.nextAlarmOverlay}>
              <Text style={[styles.nextAlarmLabel, {color: theme.overlaySubtext}]}>
                Próxima alarma
              </Text>
              <Text style={[styles.nextAlarmTime, {color: theme.overlayText}]}>
                {formatTime12(nextAlarm.time)}
              </Text>
              <Text style={[styles.greeting, {color: theme.overlaySubtext}]}>
                {theme.greeting}
              </Text>
            </View>
          ) : null}
        </View>

        <Text style={[styles.diagnostic, {color: theme.subtext}]}>
          {lastFired
            ? `Última vez que sonó de verdad: ${formatFiredAt(lastFired.timestamp)}`
            : 'Todavía no sonó ninguna alarma en este equipo'}
        </Text>

        <Text style={[styles.sectionLabel, {color: theme.subtext}]}>
          Mis alarmas
        </Text>

        <FlatList
          data={alarms}
          keyExtractor={a => a.id}
          contentContainerStyle={styles.list}
          renderItem={({item}) => (
            <TouchableOpacity
              style={[styles.row, {backgroundColor: theme.card}]}
              onPress={() => navigation.navigate('AlarmForm', {alarmId: item.id})}>
              <View>
                <Text style={[styles.time, {color: theme.text}]}>
                  {formatTime12(item.time)}
                </Text>
                <Text style={{color: theme.subtext}}>{formatDays(item.days)}</Text>
              </View>
              <Switch
                style={styles.switch}
                value={item.enabled}
                onValueChange={() => toggle(item)}
                trackColor={{false: '#c6c6d4', true: theme.accent}}
                thumbColor="#ffffff"
                ios_backgroundColor="#c6c6d4"
              />
            </TouchableOpacity>
          )}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1},
  content: {flex: 1, paddingTop: 56, paddingHorizontal: 20},
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  // Explicit width is load-bearing: on this device, Yoga's automatic
  // intrinsic-width measurement for BOLD text undercounts by roughly one
  // trailing character, so the laid-out box itself is too narrow and the
  // last character never gets drawn (confirmed with a temporary red
  // background — the box visibly ended at "Alarm", before "a"). A fixed
  // width bypasses that broken auto-measurement entirely.
  title: {fontSize: 34, fontWeight: 'bold', width: 220},
  addButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addButtonText: {color: '#fff', fontSize: 22, fontWeight: 'bold', lineHeight: 24},
  illustrationWrap: {
    marginTop: 16,
    height: 220,
    borderRadius: 24,
    overflow: 'hidden',
    position: 'relative',
  },
  nextAlarmOverlay: {position: 'absolute', left: 16, bottom: 16},
  nextAlarmLabel: {fontSize: 13},
  nextAlarmTime: {fontSize: 38, fontWeight: 'bold', marginTop: 2, width: 260},
  greeting: {fontSize: 14, marginTop: 2},
  diagnostic: {fontSize: 12, marginTop: 12},
  sectionLabel: {fontSize: 14, marginTop: 24, marginBottom: 8},
  list: {paddingBottom: 24},
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderRadius: 14,
    marginBottom: 12,
  },
  time: {fontSize: 24, fontWeight: '600', width: 170},
  // Scaled up (and given room via marginLeft) so the tap target is bigger —
  // the switch sat close enough to the row's edge that taps meant to hit it
  // sometimes landed on the row instead, opening the edit screen by mistake.
  switch: {transform: [{scale: 1.3}], marginLeft: 8},
});
