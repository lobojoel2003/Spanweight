/** Build information injected by Vite (see vite.config.ts). */
export const VERSION = __APP_VERSION__;
export const BUILD_NUMBER = __BUILD_NUMBER__;
export const COMMIT = __COMMIT__;
export const BUILD_DATE = __BUILD_DATE__;
export const VERSION_LABEL = `v${VERSION} · build ${BUILD_NUMBER} · ${COMMIT}`;
