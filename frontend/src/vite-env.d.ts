/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_APP_NAME?: string;
  readonly VITE_API_URL?: string;
  readonly VITE_REVERB_APP_KEY?: string;
  readonly VITE_REVERB_HOST?: string;
  readonly VITE_REVERB_PORT?: string;
  readonly VITE_REVERB_SCHEME?: string;
  readonly VITE_SYNTHETIC_BETA?: string;
  readonly VITE_AI_CONNECTED?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
