import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const req = createRequire(import.meta.url);
const zones = req("../electron/lib/zones.cjs");
const suivi = req("../electron/lib/suivi.cjs");
const { PREREGLAGES, DEFAUTS } = req("../electron/lib/catalogue.cjs");
const { traduire } = req("../electron/lib/options.cjs");

const cible = { espece: 25, niveau: 4, pid: 72, pv: 10 };
const allié = { espece: 25, niveau: 4, pid: 8, pv: 10 };

function partie() {
  const l = {
    journal: { actif: true, prises: new Map() },
    donnees: { especes: { 25: { n: ["Pikachu", "Pikachu"] } } },
    m: suivi.nouvelle(),
    zone: {},
    lieu: ["Route 1", "Route 1"],
    lieux: {},
    vu: { equipe: [allié], combat: null as null | { eux: unknown[] } },
  };
  function lire(combat = false, sauvage = true, adversaire: object = cible) {
    l.vu.combat = combat ? { eux: [adversaire] } : null;
    suivi.noterLieu(l.lieux, l.lieu[0], l.vu.combat, sauvage, l.m);
    return zones.observer(l, sauvage);
  }
  return { l, lire, prises: l.journal.prises };
}

describe("Une capture par zone", () => {
  it("retrouve le journal après redémarrage et sépare les tentatives", () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "cartouche-zones-"));
    try {
      const fichier = path.join(base, "run-1", "captures.json");
      const { l, lire } = partie();
      lire(true);
      lire(true);
      zones.enregistrer(fichier, l.journal);
      const reprise = zones.charger(fichier, false);
      expect(reprise.actif).toBe(true);
      expect(reprise.prises.get("Route 1")).toEqual({ etat: "attente", espece: 25, niveau: 4 });
      reprise.prises.set("Route 1", { etat: "rate" });
      reprise.actif = false;
      zones.enregistrer(fichier, reprise);
      expect(zones.charger(fichier, true)).toEqual(reprise);
      expect(zones.charger(path.join(base, "run-2", "captures.json"), true).prises.size).toBe(0);
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });
  it("active Nuzlocke sans modifier les arguments de randomisation", () => {
    expect(DEFAUTS.capturesZone).toBe(false);
    expect(PREREGLAGES.nuzlocke.capturesZone).toBe(true);
    for (const f of ["pt", "xy"])
      expect(traduire(PREREGLAGES.nuzlocke, f)).toEqual(
        traduire({ ...PREREGLAGES.nuzlocke, capturesZone: false }, f),
      );
  });
  it("fusionne les étages de même nom et distingue les numéros de route", () => {
    const cartes = zones.lieux([
      ["", ""],
      ["Route 1", "Route 1"],
      ["Route 10", "Route 10"],
      ["Forêt", "Forest"],
      ["Forêt", "Forest"],
    ]);
    expect(cartes.size).toBe(3);
    const tables = zones.disponibilites(cartes, {
      "Route 10 Grass": [1],
      "Forest Surf": [2, 3],
      "Forêt Nuit": [3, 4],
      "Route 11": [5],
    });
    expect(tables.has("Route 1")).toBe(false);
    expect([...tables.get("Forêt")]).toEqual([2, 3, 4]);
    expect([...tables.get("Route 10")]).toEqual([1]);
  });
  it("ne consomme rien sans suivi, sans lieu, contre un dresseur ou sur une lecture isolée", () => {
    const { l, lire, prises } = partie();
    l.journal.actif = false;
    lire(true);
    lire(true);
    l.journal.actif = true;
    l.lieu = [];
    lire(true);
    l.lieu = ["Route 1"];
    lire(true, false);
    lire(true, false);
    lire(true);
    lire();
    expect(prises.size).toBe(0);
  });
  it("annonce le lieu une fois et prévient une seule fois par nouveau combat", () => {
    const { l, lire, prises } = partie();
    expect(lire().message).toContain("disponible");
    expect(lire()).toBeUndefined();
    lire(true);
    lire(true);
    lire();
    lire(true);
    l.vu.equipe.push(cible);
    lire();
    expect(lire().sauver).toBe(true);
    expect(prises.get("Route 1").etat).toBe("pris");
    l.lieu = ["Route 2"];
    expect(lire().message).toContain("disponible");
    l.lieu = ["Route 1"];
    expect(lire().message).toContain("Pikachu");
    lire(true);
    expect(lire(true).message).toContain("interdite");
    expect(lire(true)).toBeUndefined();
    expect(prises.get("Route 1").etat).toBe("pris");
    expect(partie().prises.size).toBe(0);
  });
  it("attend une équipe stable sur 3DS et accepte un remplacement dans une équipe pleine", () => {
    const { l, lire, prises } = partie();
    l.vu.equipe = Array.from({ length: 6 }, (_, pid) => ({ ...allié, pid }));
    const ennemi = { espece: 25, niveau: 4 };
    lire(true, true, ennemi);
    lire(true, true, ennemi);
    lire();
    l.vu.equipe[4] = cible;
    expect(lire()).toBeUndefined();
    expect(lire().sauver).toBe(true);
    expect(prises.get("Route 1").etat).toBe("pris");
  });
  it("laisse à confirmer une fuite, un transfert au PC ou un PID différent sur DS", () => {
    for (const equipe of [[allié], [allié, { ...cible, pid: 44 }]]) {
      const { l, lire, prises } = partie();
      lire(true);
      lire(true);
      l.vu.equipe = equipe;
      lire();
      expect(lire().message).toContain("confirmer");
      expect(prises.get("Route 1").etat).toBe("attente");
    }
  });
  it("conserve une correction manuelle pendant le combat", () => {
    const { l, lire, prises } = partie();
    lire(true);
    lire(true);
    prises.set("Route 1", { etat: "rate" });
    l.vu.equipe.push(cible);
    lire();
    lire();
    expect(prises.get("Route 1").etat).toBe("rate");
  });
});
