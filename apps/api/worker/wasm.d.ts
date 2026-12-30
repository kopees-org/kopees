/** Wrangler bundles these as compiled modules. */
declare module '*.wasm' {
  const program: WebAssembly.Module;
  export default program;
}
