import { z } from 'zod';

// Mêmes règles que le serveur (le serveur revalide TOUT : ceci est du confort, pas de la sécurité).
const name = z.string().trim()
  .min(2, 'Au moins 2 caractères').max(50, '50 caractères maximum')
  .regex(/^[\p{L}][\p{L} '’-]*$/u, 'Lettres, espaces, tirets et apostrophes uniquement');

export const bookingFormSchema = z.object({
  firstName: name,
  lastName: name,
  email: z.string().trim().max(100, '100 caractères maximum').email('Email invalide'),
  phone: z.string().trim().regex(/^(?:(?:\+|00)33|0)\s*[1-9](?:[\s.-]*\d{2}){4}$/, 'Numéro français invalide (ex. 06 12 34 56 78)'),
  message: z.string().max(500, '500 caractères maximum').optional(),
  consent: z.literal(true, { error: 'Vous devez accepter pour continuer' }),
  website: z.string().optional(), // honeypot
});
