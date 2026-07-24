export function to12Hour(time: string): {hour12: number; minute: number; period: 'AM' | 'PM'} {
  const [hour24, minute] = time.split(':').map(Number);
  const period: 'AM' | 'PM' = hour24 >= 12 ? 'PM' : 'AM';
  let hour12 = hour24 % 12;
  if (hour12 === 0) hour12 = 12;
  return {hour12, minute, period};
}

export function to24Hour(hour12: number, minute: number, period: 'AM' | 'PM'): string {
  let hour24 = hour12 % 12;
  if (period === 'PM') hour24 += 12;
  return `${String(hour24).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function formatTime12(time: string): string {
  const {hour12, minute, period} = to12Hour(time);
  return `${hour12}:${String(minute).padStart(2, '0')} ${period}`;
}

export function isNightHour(time: string): boolean {
  const hour = Number(time.split(':')[0]);
  return hour < 6 || hour >= 18;
}

export function isCurrentlyNight(): boolean {
  return isNightHour(String(new Date().getHours()).padStart(2, '0') + ':00');
}
