import {generateMathQuiz, checkAnswer} from './mathQuiz';

test('generates the requested number of questions', () => {
  expect(generateMathQuiz(10)).toHaveLength(10);
});

test('every question has a correct precomputed answer', () => {
  const quiz = generateMathQuiz(20);
  for (const q of quiz) {
    const expected = q.op === '+' ? q.a + q.b : q.a - q.b;
    expect(q.answer).toBe(expected);
  }
});

test('subtraction never produces a negative operand pairing (a >= b)', () => {
  const quiz = generateMathQuiz(50);
  for (const q of quiz.filter(q => q.op === '-')) {
    expect(q.a).toBeGreaterThanOrEqual(q.b);
  }
});

test('checkAnswer validates against the precomputed answer', () => {
  const q = {a: 4, b: 2, op: '+' as const, answer: 6};
  expect(checkAnswer(q, 6)).toBe(true);
  expect(checkAnswer(q, 5)).toBe(false);
});
