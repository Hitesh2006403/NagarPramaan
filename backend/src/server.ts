import { createApp } from './app';
import { getEnv } from './config/env';

const env = getEnv();
const app = createApp();

app.listen(env.PORT, () => {
  console.log(`NagarPramaan backend listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
});
