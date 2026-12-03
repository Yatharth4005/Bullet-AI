/** Build-time values from apps/desktop/.env.local (see .env.example). Compiled into the main process. */
interface ImportMetaEnv {
  readonly MAIN_VITE_BUILTIN_KEY_GEMINI?: string
  readonly MAIN_VITE_BUILTIN_KEY_GROQ?: string
  readonly MAIN_VITE_BUILTIN_KEY_OPENROUTER?: string
  readonly MAIN_VITE_BUILTIN_KEY_XAI?: string
  /** Base URL of the sign-in API (the deployed apps/web site). */
  readonly MAIN_VITE_AUTH_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
