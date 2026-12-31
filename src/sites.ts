// The large enemy installations that have to be destroyed.
import type { Launcher } from "./airDefense";
import { combatState } from "./combatState";
import { inCombat } from "./gamePhase";
import { recordSite } from "./mission";
import { SiteKind, getSiteSpots } from "./siteLayout";

export type { SiteKind };

export interface Site extends Launcher {
  site: SiteKind;
}

export const SITE_NAMES: Record<SiteKind, string> = {
  radar: "RADAR STATION",
  fuel: "FUEL DEPOT",
  ammo: "AMMO DUMP",
  command: "COMMAND POST",
};

let built: Site[] | null = null;

export const getSites = () =>
  (built ??= getSiteSpots().map(({ kind, x, z, height }) => ({
    id: `site:${kind}`,
    launcher: true as const,
    site: kind,
    height,
    radius: 45,
    heading: 0,
    speed: 0,
    run: 0,
    rest: 1,
    destroyed: false,
    wreckTime: 0,
    smokeTimer: 0,
    x,
    y: 0,
    z,
    scale: 1,
    yaw: 0,
    pitch: 0,
    cooldown: 0,
  })));

export const isSite = (item: object): item is Site => "site" in item;
export const getSiteTargets = (): Site[] => (inCombat() ? getSites().filter((s) => !s.destroyed) : []);

export const destroySite = (s: Site) => {
  if (s.destroyed) return;
  s.destroyed = true;
  combatState.destroyed.add(s.id);
  recordSite();
};
