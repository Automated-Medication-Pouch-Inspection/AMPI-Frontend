/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 데이터를 받는 곳(src/lib/api/mode.ts). 없으면 mock. */
  readonly VITE_API_MODE?: 'mock' | 'server';
  /** API 주소의 앞부분. 없으면 /api/v1. */
  readonly VITE_API_BASE_URL?: string;
}
