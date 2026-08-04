import React from 'react';
import {render} from '@testing-library/react-native';
import AlarmListScreen from './AlarmListScreen';
import * as store from '../storage/alarmStore';

jest.mock('../storage/alarmStore');
jest.mock('../alarms/scheduler');
jest.mock('@react-navigation/native', () => {
  const {useEffect} = require('react');
  return {
    useFocusEffect: (callback: () => void) => useEffect(callback, []),
  };
});

test('renders each stored alarm time', async () => {
  (store.loadAlarms as jest.Mock).mockResolvedValue([
    {id: '1', time: '07:00', days: ['mon'], enabled: true, audioUri: '', stepGoal: 50},
  ]);
  const {findAllByText} = await render(<AlarmListScreen navigation={{navigate: jest.fn()}} />);
  expect((await findAllByText('7:00 AM')).length).toBeGreaterThan(0);
});
