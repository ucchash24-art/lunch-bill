/** Player names: letters, digits and light punctuation only. */
export const cleanName = (s: string): string => s.replace(/[^\p{L}\p{N} _\-'.]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16);
