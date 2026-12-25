// Author: yunnuo <ymz@ebox.vip>
// Description: Minimal ambient types for the prebuilt Swagger UI distribution, which ships no type declarations; the UMD bundle loads as a local asset through swagger-ui-loader.ts.
declare module 'swagger-ui-dist/swagger-ui-bundle.js?url' {
  const bundleUrl: string;
  export default bundleUrl;
}

interface SwaggerUIBundleOptions {
  domNode: HTMLElement;
  spec: Record<string, unknown>;
  supportedSubmitMethods?: string[];
  tryItOutEnabled?: boolean;
  persistAuthorization?: boolean;
  validatorUrl?: string | null;
  withCredentials?: boolean;
  deepLinking?: boolean;
}

/** The UMD distribution exposes the bundle factory as a global; callers replace the host content instead of destroying it. */
interface Window {
  SwaggerUIBundle?: (options: SwaggerUIBundleOptions) => unknown;
}
