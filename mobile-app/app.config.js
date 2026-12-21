const { checkRelease } = require('./release.cjs');

module.exports = ({ config }) => {
  if (process.env.EAS_BUILD_PROFILE === 'production' || process.env.EXPO_PUBLIC_APP_ENV === 'production' ||
      process.env.NODE_ENV === 'production') {
    checkRelease(process.env);
  }
  return config;
};
