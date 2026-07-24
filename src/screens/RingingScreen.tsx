import React, {useEffect, useRef, useState} from 'react';
import {View, Text, StyleSheet, TextInput, Button} from 'react-native';
import Sound from 'react-native-sound';
import * as StepCounter from '../native/StepCounter';
import * as RingingState from '../native/RingingState';
import {generateMathQuiz, checkAnswer, MathQuestion} from '../logic/mathQuiz';

interface Props {
  alarmId: string;
  stepGoal: number;
  audioUri: string;
  onDismissed: () => void;
}

export default function RingingScreen({stepGoal, audioUri, onDismissed}: Props) {
  const [steps, setSteps] = useState(0);
  const [useMath, setUseMath] = useState<boolean | null>(null);
  const [quiz] = useState<MathQuestion[]>(() => generateMathQuiz(10));
  const [quizIndex, setQuizIndex] = useState(0);
  const [answerText, setAnswerText] = useState('');
  const soundRef = useRef<Sound | null>(null);

  useEffect(() => {
    Sound.setCategory('Alarm');
    const source = audioUri || 'default_alarm.mp3';
    const sound = new Sound(source, source === audioUri ? '' : Sound.MAIN_BUNDLE, error => {
      if (!error) {
        sound.setNumberOfLoops(-1);
        sound.play();
      }
    });
    soundRef.current = sound;

    StepCounter.isAvailable().then(available => {
      setUseMath(!available);
      if (available) {
        StepCounter.start(setSteps);
      }
    });

    return () => {
      soundRef.current?.stop();
      soundRef.current?.release();
      StepCounter.stop();
    };
  }, [audioUri]);

  useEffect(() => {
    if (useMath === false && steps >= stepGoal) {
      dismiss();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [steps, useMath]);

  async function dismiss() {
    soundRef.current?.stop();
    StepCounter.stop();
    await RingingState.clearState();
    onDismissed();
  }

  function submitAnswer() {
    const question = quiz[quizIndex];
    if (checkAnswer(question, Number(answerText))) {
      if (quizIndex + 1 >= quiz.length) {
        dismiss();
        return;
      }
      setQuizIndex(quizIndex + 1);
    }
    setAnswerText('');
  }

  if (useMath === null) {
    return <View style={styles.container} />;
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Arriba Vagaso</Text>
      {useMath ? (
        <>
          <Text style={styles.subtitle}>
            Pregunta {quizIndex + 1} de {quiz.length}
          </Text>
          <Text style={styles.question}>
            {quiz[quizIndex].a} {quiz[quizIndex].op} {quiz[quizIndex].b} = ?
          </Text>
          <TextInput
            style={styles.input}
            keyboardType="numeric"
            value={answerText}
            onChangeText={setAnswerText}
            autoFocus
          />
          <Button title="Responder" onPress={submitAnswer} />
        </>
      ) : (
        <>
          <Text style={styles.subtitle}>Pasos dados</Text>
          <Text style={styles.question}>
            {steps} / {stepGoal}
          </Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0b1024',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  title: {color: '#fff', fontSize: 32, fontWeight: 'bold', marginBottom: 24},
  subtitle: {color: '#c9c9e0', fontSize: 16, marginBottom: 8},
  question: {color: '#fff', fontSize: 48, fontWeight: 'bold', marginBottom: 24},
  input: {
    backgroundColor: '#1c2140',
    color: '#fff',
    fontSize: 24,
    padding: 12,
    borderRadius: 8,
    width: 160,
    textAlign: 'center',
    marginBottom: 16,
  },
});
