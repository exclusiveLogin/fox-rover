/**
 * Простой лог сервиса. Префикс как у текущей заглушки.
 */

export type Logger = {
  info: (msg: string) => void;
  error: (msg: string) => void;
};

export function createLogger(prefix = '[fox-rover]'): Logger {
  return {
    info: (msg) => {
      console.log(`${prefix} ${msg}`);
    },
    error: (msg) => {
      console.error(`${prefix} ${msg}`);
    },
  };
}
