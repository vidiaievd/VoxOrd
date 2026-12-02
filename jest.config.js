module.exports = {
  preset: 'react-native',
  setupFiles: ['<rootDir>/jest.setup.js'],
  // The first test of a heavy screen suite pays the cold render (0.4 s idle, 1.5 s with the CPU
  // busy); with docker builds alongside, DictationBody / InformationTransferBody / AiReviewPanel
  // crossed Jest's 5 s default in full runs. The suites use no waitFor, so this is their only
  // limit (plan 91, phase 1).
  testTimeout: 20000,
  // The react-native preset only transforms react-native/@react-native(-community)
  // packages by default. Some deps we use ship ESM-only builds in node_modules
  // (e.g. @op-engineering/op-sqlite, @react-native-async-storage/async-storage)
  // and must be transpiled too, or Jest fails on their `import` statements.
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|@react-native-async-storage|@op-engineering)/)',
  ],
};
