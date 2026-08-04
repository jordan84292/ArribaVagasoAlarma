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

// Used for the "última vez que sonó" diagnostic (AlarmListScreen) — reuses
// formatTime12 so it reads consistently with the rest of the app instead of
// falling back to a locale-dependent Date.toLocaleString() format.
export function formatFiredAt(timestamp: number): string {
  const date = new Date(timestamp);
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const time = formatTime12(`${hh}:${mm}`);
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}/${month} ${time}`;
}
