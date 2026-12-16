// Writes src/app/themes.css from the theme recipes in packages/shared.
// Run with `pnpm --filter @bag-erp/web themes:css` after changing a recipe
// (build @bag-erp/shared first, or have `pnpm dev` running).
import { writeFileSync } from 'node:fs';
import { presetThemeCss } from '@bag-erp/shared';

const target = new URL('../src/app/themes.css', import.meta.url);
writeFileSync(target, presetThemeCss());
console.log('wrote', target.pathname);
