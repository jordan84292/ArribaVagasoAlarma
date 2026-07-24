export interface MathQuestion {
  a: number;
  b: number;
  op: '+' | '-';
  answer: number;
}

function randomInt(max: number): number {
  return Math.floor(Math.random() * (max + 1));
}

export function generateMathQuiz(count = 10): MathQuestion[] {
  const questions: MathQuestion[] = [];
  for (let i = 0; i < count; i++) {
    const op: '+' | '-' = Math.random() < 0.5 ? '+' : '-';
    if (op === '+') {
      const a = randomInt(50);
      const b = randomInt(50);
      questions.push({a, b, op, answer: a + b});
    } else {
      const a = randomInt(50);
      const b = randomInt(a); // ensures a >= b, no negative results
      questions.push({a, b, op, answer: a - b});
    }
  }
  return questions;
}

export function checkAnswer(question: MathQuestion, given: number): boolean {
  return given === question.answer;
}
