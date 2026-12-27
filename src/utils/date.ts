export interface AsiaKolkataDayRange {
  dateKey: string;
  startUtc: Date;
  endUtc: Date;
}

export const getAsiaKolkataDayRange = (
  now: Date = new Date(),
): AsiaKolkataDayRange => {
  const dateKey = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);

  const startUtc = new Date(`${dateKey}T00:00:00.000+05:30`);
  const endUtc = new Date(startUtc.getTime() + 24 * 60 * 60 * 1000);

  return { dateKey, startUtc, endUtc };
};
