/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SHOW_DEMO_HINTS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
