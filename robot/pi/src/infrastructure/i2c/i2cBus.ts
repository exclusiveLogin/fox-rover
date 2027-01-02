/** Порт I2C: запись регистра. Фейк и живая шина реализуют одно. */

export type I2cBus = {
  readonly fake: boolean;
  writeByte: (addr: number, reg: number, value: number) => Promise<void>;
  close: () => Promise<void>;
};
