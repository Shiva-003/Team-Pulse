// See https://svelte.dev/docs/kit/types#app.d.ts
declare global {
  namespace App {
    // Intentionally empty: the SPA keeps session state in the auth store, not in locals/page data.
  }
}

export {};
