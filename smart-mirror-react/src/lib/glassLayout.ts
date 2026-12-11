/**
 * Where the mirror wears liquid glass (components/GlassPane): which modules
 * stand on a pane when their definition does not say (`glass` there wins
 * either way), and which regions are one pane as a whole. The panes' sizes
 * in each place are styles/glass/layout.css.
 */
import type { ModuleDefinition, ModuleName, Position } from "../types";
import type { GlassSide } from "./glassRain";

/** In the side columns: the clock, the weather and the rain strip — one
 *  pane each, a column of them. */
const IN_COLUMNS: readonly ModuleName[] = ["clock", "weather", "precipnowcast"];

/** The modules on glass by default, by the region they are in. */
const ON_GLASS: Partial<Record<Position, readonly ModuleName[]>> = {
  top_left: IN_COLUMNS,
  top_right: IN_COLUMNS,
  // The foot of the left column: the Pi box.
  bottom_left: ["systeminfo"],
};

/** Regions that are one pane as a whole, whatever is in them: the football
 *  panel between the columns. */
export const GLASS_REGIONS: ReadonlySet<Position> = new Set<Position>([
  "top_center",
]);

/** Whether a module stands on a pane: its own `glass`, else the layout's. */
export function onGlass(definition: ModuleDefinition): boolean {
  return (
    definition.glass ??
    ON_GLASS[definition.position]?.includes(definition.module) ??
    false
  );
}

/** The rain a pane collects: the left column's or the right one's. The
 *  panes elsewhere stay dry. */
export function rainSide(position: Position): GlassSide | undefined {
  if (position === "top_left") return "left";
  if (position === "top_right") return "right";
  return undefined;
}
