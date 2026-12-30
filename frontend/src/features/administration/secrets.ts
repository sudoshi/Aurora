/** Same rule as the server, which masks these settings and ignores them when empty. */
export const isSecretKey = (key: string) => /(secret|password|private_key)/i.test(key);
