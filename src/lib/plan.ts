import paddyV1 from "../plans/paddy-v1.json";
import type { Plan } from "./types.ts";

/** The active plan. For now always Paddy Workout V1; plan selection comes later. */
export const plan = paddyV1 as unknown as Plan;

export const findDay = (id: number) => plan.days.find(p => p.id == id)!;
