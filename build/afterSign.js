module.exports = async function (context) {
  // No-op afterSign hook.
  // To notarize your app with Apple, uncomment and configure the example below.
  /*
  const { notarize } = require('@electron/notarize');
  await notarize({
    appBundleId: 'com.flutebyte.whatsappautomation',
    appPath: `${context.appOutDir}/WhatsApp Automation.app`,
    appleId: process.env.APPLE_ID,
    appleIdPassword: process.env.APPLE_APP_SPECIFIC_PASSWORD,
  });
  */
};
