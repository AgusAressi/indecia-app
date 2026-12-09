/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 'true' solo en la compilación de la demo pública (D-152). */
  readonly VITE_DEMO_MODE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
