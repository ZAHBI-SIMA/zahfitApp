import { extendAllHorizons } from "@/modules/classes/classes.service";
import { runCronJob } from "@/modules/operations/operations.service";

/**
 * Prolonge le planning des cours réguliers (8 semaines glissantes), à
 * appeler une fois par jour par un planificateur avec l'en-tête
 * « Authorization: Bearer <CRON_SECRET> ».
 */
export async function GET(request: Request) {
  return runCronJob(request, "planning", () => extendAllHorizons());
}
