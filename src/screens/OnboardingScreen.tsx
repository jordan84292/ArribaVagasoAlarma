import React, {useCallback, useEffect, useState} from 'react';
import {Alert, View, Text, StyleSheet, Button, ScrollView, AppState} from 'react-native';
import * as AlarmScheduler from '../native/AlarmScheduler';
import * as DeviceAdmin from '../native/DeviceAdmin';
import * as Power from '../native/Power';
import * as MotoActions from '../native/MotoActions';
import {ensureExactAlarmPermission} from '../alarms/scheduler';
import {setOnboardingComplete} from '../storage/onboarding';
import {isCurrentlyNight} from '../utils/time';
import {getDayNightTheme} from '../theme/dayNightTheme';
import SkyIllustration from '../components/SkyIllustration';

export default function OnboardingScreen({navigation}: any) {
  const night = isCurrentlyNight();
  const theme = getDayNightTheme(night);

  const [exactAlarmGranted, setExactAlarmGranted] = useState<boolean | null>(null);
  const [adminActive, setAdminActive] = useState<boolean | null>(null);
  const [batteryUnrestricted, setBatteryUnrestricted] = useState<boolean | null>(null);

  // All three permissions are granted through a separate system Settings
  // screen the user has to leave the app to reach — refresh status whenever
  // the app comes back to the foreground, not just once on mount, or a
  // granted permission would still show as pending until a manual re-check.
  const refresh = useCallback(() => {
    AlarmScheduler.canScheduleExactAlarms().then(setExactAlarmGranted);
    DeviceAdmin.isActive().then(setAdminActive);
    Power.isIgnoringBatteryOptimizations().then(setBatteryUnrestricted);
  }, []);

  useEffect(() => {
    refresh();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') refresh();
    });
    return () => subscription.remove();
  }, [refresh]);

  async function handleContinue() {
    await setOnboardingComplete();
    navigation.replace('AlarmList');
  }

  // Battery optimization is gated too, not just "muy recomendado" — an app
  // Android is still allowed to background-restrict can have its exact
  // alarms silently dropped even though SCHEDULE_EXACT_ALARM is granted;
  // this is the single most common real-world cause of "the alarm just
  // didn't ring" reports and it's a free one-tap grant, so there's no good
  // reason to let the user skip past it.
  const canContinue = exactAlarmGranted === true && batteryUnrestricted === true;

  async function openMotoActions() {
    const opened = await MotoActions.openChopChopSettings();
    if (!opened) {
      Alert.alert(
        'No encontrado',
        'Este equipo no tiene el ajuste de Motorola "Linterna rápida". Buscalo a mano en Ajustes > Gestos.',
      );
    }
  }

  return (
    <View style={[styles.container, {backgroundColor: theme.bg}]}>
      <View style={styles.illustrationWrap}>
        <SkyIllustration night={night} />
      </View>
      <ScrollView style={styles.content} contentContainerStyle={styles.contentInner}>
        <Text style={[styles.heading, {color: theme.text}]}>Bienvenido</Text>
        <Text style={[styles.intro, {color: theme.subtext}]}>
          Arriba Vagaso solo se apaga caminando (o respondiendo cuentas si tu
          teléfono no tiene sensor de pasos). Para que las alarmas suenen de
          verdad, necesita estos permisos:
        </Text>

        <View style={[styles.card, {backgroundColor: theme.card}]}>
          <Text style={[styles.cardTitle, {color: theme.text}]}>
            Alarmas y recordatorios
          </Text>
          <Text style={[styles.cardBody, {color: theme.subtext}]}>
            Obligatorio. Sin este permiso, Android no te deja programar
            alarmas exactas y la app no puede despertarte a la hora que
            elegiste.
          </Text>
          <Text style={[styles.status, {color: exactAlarmGranted ? theme.accent : theme.subtext}]}>
            {exactAlarmGranted === null
              ? 'Verificando…'
              : exactAlarmGranted
              ? '✓ Activado'
              : 'Pendiente'}
          </Text>
          {!exactAlarmGranted ? (
            <Button
              title="Activar"
              color={theme.accent}
              onPress={ensureExactAlarmPermission}
            />
          ) : null}
        </View>

        <View style={[styles.card, {backgroundColor: theme.card}]}>
          <Text style={[styles.cardTitle, {color: theme.text}]}>
            Administrador del dispositivo
          </Text>
          <Text style={[styles.cardBody, {color: theme.subtext}]}>
            Opcional. Evita que desinstales la app sin querer (o que la
            desinstales para saltarte la alarma). Se puede activar más tarde.
          </Text>
          <Text style={[styles.status, {color: adminActive ? theme.accent : theme.subtext}]}>
            {adminActive === null
              ? 'Verificando…'
              : adminActive
              ? '✓ Activado'
              : 'Pendiente'}
          </Text>
          {!adminActive ? (
            <Button
              title="Activar"
              color={theme.accent}
              onPress={() => DeviceAdmin.requestActivation()}
            />
          ) : null}
        </View>

        <View style={[styles.card, {backgroundColor: theme.card}]}>
          <Text style={[styles.cardTitle, {color: theme.text}]}>
            Optimización de batería
          </Text>
          <Text style={[styles.cardBody, {color: theme.subtext}]}>
            Muy recomendado. Si el sistema restringe la app en segundo plano
            puede cancelar la alarma sin avisar. En algunos equipos (Motorola
            y otras marcas) además hay un ajuste propio del fabricante para
            "inicio automático" o "apps protegidas" en Batería, separado de
            este — conviene revisarlo también ahí.
          </Text>
          <Text
            style={[
              styles.status,
              {color: batteryUnrestricted ? theme.accent : theme.subtext},
            ]}>
            {batteryUnrestricted === null
              ? 'Verificando…'
              : batteryUnrestricted
              ? '✓ Activado'
              : 'Pendiente'}
          </Text>
          {!batteryUnrestricted ? (
            <Button
              title="Activar"
              color={theme.accent}
              onPress={Power.requestIgnoreBatteryOptimizations}
            />
          ) : null}
        </View>

        <View style={[styles.card, {backgroundColor: theme.card}]}>
          <Text style={[styles.cardTitle, {color: theme.text}]}>
            Gesto de "linterna al agitar"
          </Text>
          <Text style={[styles.cardBody, {color: theme.subtext}]}>
            En equipos Motorola, agitar el teléfono prende o apaga la
            linterna — puede confundirse con un movimiento normal y no tiene
            nada que ver con esta app. Si te molesta, apagalo acá.
          </Text>
          <Button title="Revisar" color={theme.accent} onPress={openMotoActions} />
        </View>

        <View style={styles.continueRow}>
          <Button
            title="Continuar"
            color={theme.accent}
            disabled={!canContinue}
            onPress={handleContinue}
          />
          {!canContinue ? (
            <Text style={[styles.continueHint, {color: theme.subtext}]}>
              {!exactAlarmGranted && !batteryUnrestricted
                ? 'Activá "Alarmas y recordatorios" y "Optimización de batería" para continuar.'
                : !exactAlarmGranted
                ? 'Activá "Alarmas y recordatorios" para continuar.'
                : 'Activá "Optimización de batería" para continuar.'}
            </Text>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1},
  illustrationWrap: {height: 180},
  content: {flex: 1},
  contentInner: {padding: 20, paddingBottom: 40},
  heading: {fontSize: 28, fontWeight: 'bold', marginBottom: 8, width: 260},
  intro: {fontSize: 15, lineHeight: 21, marginBottom: 20},
  card: {borderRadius: 16, padding: 16, marginBottom: 16},
  cardTitle: {fontSize: 17, fontWeight: '600', marginBottom: 6},
  cardBody: {fontSize: 14, lineHeight: 19, marginBottom: 10},
  status: {fontSize: 13, fontWeight: '600', marginBottom: 8},
  continueRow: {marginTop: 8, alignItems: 'center'},
  continueHint: {fontSize: 12, marginTop: 8, textAlign: 'center'},
});
