/** Player names: letters, digits and light punctuation only, shared by client and server. */
export const cleanName = (s: string): string => s.replace(/[^\p{L}\p{N} _\-'.]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16);
