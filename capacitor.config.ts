
import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.gwaliorhub.app',
  appName: 'GwaliorHub',
  webDir: 'www',
  server: {
    url: 'https://gwaliorhub.vercel.app',
    cleartext: false
  }
};

export default config;
