import React, {useEffect, useRef, useState} from 'react';
import {View, Text, StyleSheet, TextInput, Button} from 'react-native';
import * as StepCounter from '../native/StepCounter';
import * as RingingState from '../native/RingingState';
import * as RingingServiceControl from '../native/RingingService';
import * as LockTask from '../native/LockTask';
import {generateMathQuiz, checkAnswer, MathQuestion} from '../logic/mathQuiz';
import {isCurrentlyNight} from '../utils/time';
import {getDayNightTheme} from '../theme/dayNightTheme';
import SkyIllustration from '../components/SkyIllustration';

interface Props {
  alarmId: string;
  stepGoal: number;
  audioUri: string;
  onDismissed: () => void;
}

const STEP_STALL_MS = 18000;

// Sound + step counting are owned by the native RingingService (started in
// App.tsx's beginRinging) so they survive this screen — and the whole
// app — being closed. This component is just a view into that state: it
// displays progress and, for the math-quiz fallback where the service has
// no way to judge completion itself, tells the service when to stop.
export default function RingingScreen({stepGoal, onDismissed}: Props) {
  const [steps, setSteps] = useState(0);
  const [useMath, setUseMath] = useState<boolean | null>(null);
  const [stalled, setStalled] = useState(false);
  const [quiz] = useState<MathQuestion[]>(() => generateMathQuiz(10));
  const [quizIndex, setQuizIndex] = useState(0);
  const [answerText, setAnswerText] = useState('');
  const finishedRef = useRef(false);

  useEffect(() => {
    // Screen pinning while ringing: hides Home/Recents/notification-shade
    // so the alarm can't be swiped away or backgrounded. Always paired with
    // LockTask.stop() below (both on cleanup and in finish()) — the user
    // can still always escape it via Android's own long-press-back+recents
    // unpin gesture, so this is a UX hurdle, not a lockout risk.
    LockTask.start();

    function finish() {
      if (finishedRef.current) return;
      finishedRef.current = true;
      LockTask.stop();
      RingingState.clearState();
      onDismissed();
    }

    // The service dismisses itself the instant the step goal is reached —
    // this is what tells the UI to leave the ringing screen when it wasn't
    // the one that decided the goal was met (it usually isn't: detection
    // runs natively regardless of whether this screen is even mounted).
    const unsubscribeDismissed = RingingServiceControl.onDismissed(finish);

    let unsubscribeSteps: (() => void) | null = null;
    StepCounter.isAvailable().then(available => {
      setUseMath(!available);
      if (available) {
        RingingServiceControl.getCurrentSteps().then(setSteps);
        unsubscribeSteps = RingingServiceControl.onStep(setSteps);
      }
    });

    return () => {
      unsubscribeDismissed();
      unsubscribeSteps?.();
      LockTask.stop();
    };
  }, []);

  // Resets on every new step, so the message only shows after a real gap —
  // without this, a half-asleep user staring at a frozen-looking number has
  // no way to tell "still detecting" apart from "broken".
  useEffect(() => {
    if (useMath !== false) return;
    setStalled(false);
    const timer = setTimeout(() => setStalled(true), STEP_STALL_MS);
    return () => clearTimeout(timer);
  }, [steps, useMath]);

  function submitAnswer() {
    const question = quiz[quizIndex];
    if (checkAnswer(question, Number(answerText))) {
      if (quizIndex + 1 >= quiz.length) {
        // Stopping the service triggers its own dismissed event, which
        // finish() (subscribed above) reacts to — same path the step-goal
        // case uses, instead of a second copy of the cleanup logic here.
        RingingServiceControl.stop();
        return;
      }
      setQuizIndex(quizIndex + 1);
    }
    setAnswerText('');
  }

  // Reflects the moment the alarm actually went off, not re-evaluated per render.
  const [night] = useState(isCurrentlyNight);
  const theme = getDayNightTheme(night);

  if (useMath === null) {
    return <View style={[styles.container, {backgroundColor: theme.bg}]} />;
  }

  return (
    <View style={[styles.container, {backgroundColor: theme.bg}]}>
      <View style={styles.illustrationWrap}>
        <SkyIllustration night={night} />
      </View>
      <View style={styles.content}>
        <Text style={[styles.title, {color: theme.text}]}>Arriba Vagaso</Text>
        {useMath ? (
          <>
            <Text style={[styles.subtitle, {color: theme.subtext}]}>
              Pregunta {quizIndex + 1} de {quiz.length}
            </Text>
            <Text style={[styles.question, {color: theme.text}]}>
              {quiz[quizIndex].a} {quiz[quizIndex].op} {quiz[quizIndex].b} = ?
            </Text>
            <TextInput
              style={[styles.input, {backgroundColor: theme.card, color: theme.text}]}
              keyboardType="numeric"
              value={answerText}
              onChangeText={setAnswerText}
              autoFocus
            />
            <Button title="Responder" color={theme.accent} onPress={submitAnswer} />
          </>
        ) : (
          <>
            <Text style={[styles.subtitle, {color: theme.subtext}]}>Pasos dados</Text>
            <Text style={[styles.question, {color: theme.text}]}>
              {steps} / {stepGoal}
            </Text>
            {stalled ? (
              <Text style={[styles.stalledHint, {color: theme.subtext}]}>
                Seguimos esperando, movete más fuerte
              </Text>
            ) : null}
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1},
  illustrationWrap: {height: 200},
  content: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  // width: '100%' is load-bearing for two reasons: inside an
  // alignItems:'center' container Text otherwise sizes to its unwrapped
  // content width instead of the screen width; and on this device, Yoga's
  // automatic intrinsic-width measurement for BOLD text undercounts by
  // roughly one trailing character, so an explicit width is required to
  // get a correctly-sized box at all (see AlarmListScreen.tsx `title`).
  title: {fontSize: 32, fontWeight: 'bold', marginBottom: 24, width: '100%', textAlign: 'center'},
  subtitle: {fontSize: 16, marginBottom: 8, width: '100%', textAlign: 'center'},
  question: {fontSize: 48, fontWeight: 'bold', marginBottom: 24, width: '100%', textAlign: 'center'},
  stalledHint: {fontSize: 14, width: '100%', textAlign: 'center', marginTop: -12, marginBottom: 24},
  input: {
    fontSize: 24,
    padding: 12,
    borderRadius: 8,
    width: 160,
    textAlign: 'center',
    marginBottom: 16,
  },
});
