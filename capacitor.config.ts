import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.mrahmed.quizer",
  appName: "Mr. Ahmed Quiz",
  webDir: "dist/public",
  backgroundColor: "#000000",
  server: {
    url: "https://ahmedapp.up.railway.app",
    androidScheme: "https",
    errorPath: "offline.html",
  },
  android: {
    backgroundColor: "#000000",
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
