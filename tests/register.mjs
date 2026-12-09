import { register } from 'node:module';

register(new URL('./resolve-js.mjs', import.meta.url));
