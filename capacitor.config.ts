import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.fintrack.app',
  appName: 'Fin-Track',
  webDir: 'dist',
  android: {
    // Les appels à l'API passent en HTTPS ; aucun contenu mixte n'est autorisé.
    allowMixedContent: false,
  },
  server: {
    // Origine de la WebView : https://localhost (à autoriser dans le CORS de l'API).
    androidScheme: 'https',
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: false,
      backgroundColor: '#f5f6fa',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
    },
  },
}

export default config
