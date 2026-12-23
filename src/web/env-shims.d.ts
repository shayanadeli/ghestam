/**
 * Minimal ambient declarations for Cloudflare Worker binding types referenced by
 * src/shared/types.ts. The web tsconfig does not load @cloudflare/workers-types,
 * and the browser bundle never touches these bindings at runtime.
 */
interface D1Database {}
interface Fetcher {}
