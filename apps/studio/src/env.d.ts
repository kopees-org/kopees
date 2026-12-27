/** Build settings Vite puts in the code. The API address is read in apiConfig.ts. */
interface ImportMeta {
  readonly env: { readonly VITE_SPEED_REPORTS?: string; readonly VITE_LANDING?: string };
}
