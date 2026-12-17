/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare const __APP_VERSION__: string;
declare const __BUILD_NUMBER__: string;
declare const __COMMIT__: string;
declare const __BUILD_DATE__: string;

declare module '*.mjs?url' {
  const url: string;
  export default url;
}
