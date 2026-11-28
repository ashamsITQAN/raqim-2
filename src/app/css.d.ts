import 'react';

declare module 'react' {
  interface CSSProperties {
    /** The place of a field in a name, for the order its fields are laid down in. */
    '--at'?: number;
  }
}

declare global {
  /** The version in package.json, set by the build. */
  const __RAQIM_VERSION__: string;
}
