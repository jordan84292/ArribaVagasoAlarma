import React, {useCallback, useState} from 'react';
import {View, Text, StyleSheet, FlatList, Switch, TouchableOpacity} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import type {Alarm} from '../types/Alarm';
import {loadAlarms, saveAlarm} from '../storage/alarmStore';
import {scheduleAlarm, cancelAlarm} from '../alarms/scheduler';

function isNightTime(): boolean {
  const hour = new Date().getHours();
  return hour < 6 || hour >= 20;
}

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
  const night = isNightTime();

  const refresh = useCallback(() => {
    loadAlarms().then(setAlarms);
  }, []);

  useFocusEffect(refresh);

  async function toggle(alarm: Alarm) {
    const updated = {...alarm, enabled: !alarm.enabled};
    await saveAlarm(updated);
    if (updated.enabled) {
      await scheduleAlarm(updated);
    } else {
      await cancelAlarm(updated.id);
    }
    refresh();
  }

  const theme = night
    ? {
        bg: '#0b1024',
        card: '#1c2140',
        text: '#ffffff',
        subtext: '#a9a9c9',
        accent: '#7c6ff0',
        greeting: 'Buenas noches',
      }
    : {
        bg: '#fdf3df',
        card: '#ffffff',
        text: '#1a3a1a',
        subtext: '#5f7a5f',
        accent: '#2e8b57',
        greeting: '¡Buenos días!',
      };

  const nextAlarm = alarms
    .filter(a => a.enabled)
    .sort((a, b) => a.time.localeCompare(b.time))[0];

  return (
    <View style={[styles.container, {backgroundColor: theme.bg}]}>
      <View style={styles.header}>
        <Text style={[styles.title, {color: theme.text}]}>Alarma</Text>
        <TouchableOpacity
          style={[styles.addButton, {backgroundColor: theme.accent}]}
          onPress={() => navigation.navigate('AlarmForm')}>
          <Text style={styles.addButtonText}>+</Text>
        </TouchableOpacity>
      </View>

      {nextAlarm ? (
        <View style={styles.nextAlarmBlock}>
          <Text style={[styles.nextAlarmLabel, {color: theme.subtext}]}>
            Próxima alarma
          </Text>
          <Text style={[styles.nextAlarmTime, {color: theme.text}]}>
            {nextAlarm.time}
          </Text>
          <Text style={[styles.greeting, {color: theme.subtext}]}>
            {theme.greeting}
          </Text>
        </View>
      ) : null}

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
              <Text style={[styles.time, {color: theme.text}]}>{item.time}</Text>
              <Text style={{color: theme.subtext}}>{formatDays(item.days)}</Text>
            </View>
            <Switch value={item.enabled} onValueChange={() => toggle(item)} />
          </TouchableOpacity>
        )}
      />
      {/* TEMPORARY: link to the debug tools screen, removed once Tasks 7/8/13 are verified. */}
      <TouchableOpacity onPress={() => navigation.navigate('Debug')}>
        <Text style={[styles.debugLink, {color: theme.subtext}]}>debug</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, paddingTop: 56, paddingHorizontal: 20},
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {fontSize: 34, fontWeight: 'bold'},
  addButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addButtonText: {color: '#fff', fontSize: 22, fontWeight: 'bold', lineHeight: 24},
  nextAlarmBlock: {marginTop: 24},
  nextAlarmLabel: {fontSize: 14},
  nextAlarmTime: {fontSize: 44, fontWeight: 'bold', marginTop: 4},
  greeting: {fontSize: 15, marginTop: 4},
  sectionLabel: {fontSize: 14, marginTop: 28, marginBottom: 8},
  list: {paddingBottom: 24},
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderRadius: 14,
    marginBottom: 12,
  },
  time: {fontSize: 24, fontWeight: '600'},
  debugLink: {textAlign: 'center', fontSize: 12, paddingVertical: 8},
});
