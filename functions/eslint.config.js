module.exports = [
  {
    files: [`**/*.js`],
    ignores: [`node_modules/**`],
    languageOptions: {
      ecmaVersion: `latest`,
      sourceType: `commonjs`,
      globals: {
        Buffer: `readonly`,
        URL: `readonly`,
        exports: `writable`,
        module: `readonly`,
        require: `readonly`
      }
    },
    rules: {
      [`no-undef`]: `error`,
      [`no-unused-vars`]: [`error`, { argsIgnorePattern: `^_` }]
    }
  }
];
