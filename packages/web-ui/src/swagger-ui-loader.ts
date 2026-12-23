// Author: yunnuo <ymz@ebox.vip>
// Description: Loads the prebuilt Swagger UI UMD bundle as a local hashed asset when the API reference mounts; the distribution is never re-bundled or fetched from a CDN.
import bundleUrl from 'swagger-ui-dist/swagger-ui-bundle.js?url';

type SwaggerUIBundle = (options: SwaggerUIBundleOptions) => unknown;

let pending: Promise<SwaggerUIBundle> | undefined;

// Concurrent mounts share one script injection through the memoized promise. A failed
// load removes its script element and clears the memo so the next mount can retry.
export function loadSwaggerUI(): Promise<SwaggerUIBundle> {
  pending ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = bundleUrl;
    script.addEventListener('load', () => {
      script.remove();
      // The UMD distribution assigns the bundle factory to the global scope.
      const bundle = window.SwaggerUIBundle;
      if (bundle) resolve(bundle);
      else { pending = undefined; reject(new Error('Swagger UI bundle loaded without its global factory')); }
    });
    script.addEventListener('error', () => {
      script.remove();
      pending = undefined;
      reject(new Error(`Swagger UI bundle failed to load from ${bundleUrl}`));
    });
    document.head.appendChild(script);
  });
  return pending;
}
