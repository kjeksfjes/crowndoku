import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }

/** The commit a build comes from, for bug reports; "+" when it has uncommitted changes. */
function commit(): string {
  try {
    const sha = execSync('git rev-parse --short HEAD').toString().trim()
    const dirty = execSync('git status --porcelain').toString().trim() !== ''
    return dirty ? `${sha}+` : sha
  } catch {
    // Built outside a git checkout (e.g. from a source archive).
    return 'no commit'
  }
}

export default defineConfig({
  plugins: [vue()],
  worker: { format: 'es' },
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __APP_COMMIT__: JSON.stringify(commit()),
  },
})
