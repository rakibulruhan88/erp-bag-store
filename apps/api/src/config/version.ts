import { readFileSync } from 'node:fs';

interface PackageJson {
  version: string;
}

// Resolves to apps/api/package.json from both src/config and dist/config.
const packageJson = JSON.parse(
  readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
) as PackageJson;

export const APP_VERSION = packageJson.version;
