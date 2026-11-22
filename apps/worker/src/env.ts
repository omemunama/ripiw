export type Bindings = {
  DB: D1Database;
  ASSETS: Fetcher;
  LOGOS: R2Bucket;
  APP_HOST: string;
  IP_SALT?: string;
};
export type AppEnv = { Bindings: Bindings };
