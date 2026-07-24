module.exports = {
  preset: '@react-native/jest-preset',
  // The default preset only transforms react-native/@react-native(-community)
  // packages; @react-native-async-storage ships untranspiled ESM and needs
  // to be added explicitly or Jest chokes on its `import` statements.
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|@react-native-async-storage)/)',
  ],
};
