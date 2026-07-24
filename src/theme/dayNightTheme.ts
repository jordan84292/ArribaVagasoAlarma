export interface DayNightTheme {
  bg: string;
  card: string;
  text: string;
  subtext: string;
  accent: string;
  overlayText: string;
  overlaySubtext: string;
  greeting: string;
}

export function getDayNightTheme(night: boolean): DayNightTheme {
  return night
    ? {
        bg: '#0b1024',
        card: '#1c2140',
        text: '#ffffff',
        subtext: '#a9a9c9',
        accent: '#7c6ff0',
        overlayText: '#ffffff',
        overlaySubtext: '#d8d8ec',
        greeting: 'Buenas noches',
      }
    : {
        bg: '#fdf3df',
        card: '#ffffff',
        text: '#1a3a1a',
        subtext: '#5f7a5f',
        accent: '#2e8b57',
        overlayText: '#1a3a1a',
        overlaySubtext: '#3d5a3d',
        greeting: '¡Buenos días!',
      };
}
