import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'
import type { InlineConfig } from 'vite'

export interface ProjectBuildPaths {
  projectDir: string
  /** Folder containing the `@bullet/plant` package source. */
  sdkDir: string
  /** node_modules folder that project imports resolve against. */
  runtimeNodeModules: string
}

/** Vite settings shared by the live preview and the publish build of a generated project. */
export function baseProjectConfig(p: ProjectBuildPaths): InlineConfig {
  return {
    configFile: false,
    envFile: false,
    root: p.projectDir,
    cacheDir: path.join(p.projectDir, '.bullet', 'cache'),
    appType: 'spa',
    clearScreen: false,
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: [{ find: /^@bullet\/plant$/, replacement: path.join(p.sdkDir, 'src', 'index.ts') }],
      // The SDK lives outside the project tree; make sure it shares the project's React.
      dedupe: ['react', 'react-dom'],
    },
  }
}
