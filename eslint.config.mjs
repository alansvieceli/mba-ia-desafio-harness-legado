import js from '@eslint/js'
import { defineConfig } from 'eslint/config'
import tseslint from 'typescript-eslint'

export default defineConfig(
  { ignores: ['**/node_modules/**', 'api/dist/**', 'web/dist/**'] },
  // Comentários não desligam nem reconfiguram regras: cada um deles vira aviso, que reprova.
  { linterOptions: { noInlineConfig: true } },
  {
    files: ['api/**/*.{ts,tsx,mts,cts}', 'web/**/*.{ts,tsx,mts,cts}'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    rules: {
      '@typescript-eslint/no-unused-vars': 'error',
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },
)
