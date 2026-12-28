/** The few Node calls the tests need, declared loosely here so browser code does not pick up Node's global types. */
declare module 'node:fs' { const fs: any; export default fs; }
declare module 'node:os' { const os: any; export default os; }
declare module 'node:path' { const path: any; export default path; }
declare module 'node:http' { const http: any; export default http; export const request: any; }
declare module 'node:zlib' { const zlib: any; export default zlib; }
