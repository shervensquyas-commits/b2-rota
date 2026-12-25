/** "Três Lagoas - MS", "Três Lagoas/MS" → "Três Lagoas": com a UF colada, a busca achava que era outra cidade. */
export const semUF = (c: string) => c.replace(/\s*(?:[-–/,(]\s*|\s)[A-Z]{2}\)?\s*$/, '').trim();
