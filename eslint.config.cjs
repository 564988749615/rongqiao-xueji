// Architecture guard for browser code (formatting is Prettier's job). Ceiling only goes down (ADR-019).
module.exports = [
  {
    files: ['web/**/*.js'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'script' },
    rules: { complexity: ['error', 65] },
  },
];
