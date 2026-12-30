import { useLifeOS } from "./LifeOSContext";
import { stripFor } from "./strips";

/** The accent color's whole strip. */
export const useStrip = () => stripFor(useLifeOS().workspace.settings.accent);
