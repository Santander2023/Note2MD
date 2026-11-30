import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.note2md.mobile',
  appName: 'Note2MD',
  webDir: 'www',
  bundledWebRuntime: false,
  backgroundColor: '#0b0f19',
  android: {
    allowMixedContent: false
  }
};

export default config;
