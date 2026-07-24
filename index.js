/**
 * @format
 */

// Must be the very first import: uuid's v4() needs crypto.getRandomValues(),
// which Hermes doesn't provide natively — this shims global.crypto.
import 'react-native-get-random-values';
import { AppRegistry } from 'react-native';
import App from './App';
import { name as appName } from './app.json';

AppRegistry.registerComponent(appName, () => App);
