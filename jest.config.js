module.exports = {
  preset: '@react-native/jest-preset',
  // The default preset only transforms react-native/@react-native(-community)
  // packages; @react-native-async-storage, @react-native-documents,
  // @react-navigation, react-native-sound, and uuid all ship untranspiled
  // ESM and need to be added explicitly or Jest chokes on their
  // `import`/`export` statements.
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|@react-native-async-storage|@react-native-documents|@react-navigation|react-native-sound|uuid)/)',
  ],
};
