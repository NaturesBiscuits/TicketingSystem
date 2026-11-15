export const pricePattern = /^\d{1,7}(\.\d{1,2})?$/;
export const majorToMinor = (value: string): number => {
  const [whole, fraction = ""] = value.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
};
export const minorToInput = (value: number): string =>
  `${Math.floor(value / 100)}.${String(value % 100).padStart(2, "0")}`;
