export interface SeedServiceTemplate {
  name: string;
  duration_mins: number;
  price: number;
}

/**
 * Default services seeded for a new Hair Salon business during onboarding.
 * [Assumption]: default durations (mins) and prices (INR) for MVP pilot salons.
 */
export const HAIR_SALON_DEFAULT_SERVICES: readonly SeedServiceTemplate[] = [
  { name: 'Haircut', duration_mins: 30, price: 300 },
  { name: 'Beard Trim', duration_mins: 15, price: 150 },
  { name: 'Hair Wash', duration_mins: 15, price: 150 },
];
