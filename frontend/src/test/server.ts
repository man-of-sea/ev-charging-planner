import { setupServer } from 'msw/node';

// Base URL injected through `test.env` in vite.config.ts.
export const API = 'http://api.test';

// Each test registers the handlers it needs with server.use(...).
export const server = setupServer();
