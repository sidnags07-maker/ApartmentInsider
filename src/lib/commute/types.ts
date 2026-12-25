// Shared commute types. Pure types: safe to import from client components.

export type Mode = "drive" | "transit" | "walk" | "bike";

// null = we checked and there is no route by this mode (e.g. no transit nearby).
export type Leg = { minutes: number; meters: number } | null;

// A mode that is missing means "not checked" (different from null = "no route").
export type Commutes = Partial<Record<Mode, Leg>>;

export type Point = { lat: number; lng: number };
