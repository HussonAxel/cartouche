// Une zone correspond au nom de lieu de la ROM, comme pour le carnet des Pokémon vus.
// Seul le journal est persistant. Une lecture de mémoire isolée ne valide jamais une prise.
const { lire, ecrire } = require("./util.cjs");
const { t, langue } = require("./langue.cjs");
const { nomDe } = require("./suivi.cjs");

function charger(fichier, actif) {
  const contenu = lire(fichier, { actif, prises: [] });
  return { actif: contenu.actif, prises: new Map(contenu.prises) };
}

function enregistrer(fichier, journal) {
  ecrire(fichier, { actif: journal.actif, prises: [...journal.prises] });
}

const nom = (paire) => paire[langue() === "en" ? 1 : 0] || paire[0];

function lieux(noms) {
  return new Map(noms.filter((p) => /\p{L}/u.test(p?.[0] ?? "")).map((p) => [p[0], p]));
}

// FVX ajoute la méthode de rencontre au nom localisé. Ne pas confondre Route 1 et Route 10.
function disponibilites(cartes, tables) {
  const alias = [];
  for (const [cle, paire] of cartes) for (const texte of new Set(paire)) if (texte) alias.push([texte, cle]);
  alias.sort((a, b) => b[0].length - a[0].length);
  const resultat = new Map();
  for (const [titre, ids] of Object.entries(tables ?? {})) {
    const entree = alias.find(([s]) => titre === s || titre.startsWith(s + " "));
    if (!entree) continue;
    const cle = entree[1];
    if (!resultat.has(cle)) resultat.set(cle, new Set());
    for (const id of ids) resultat.get(cle).add(id);
  }
  return resultat;
}

function statut(prise, donnees) {
  if (!prise) return t("Capture disponible");
  if (prise.etat === "rate") return t("Rencontre ratée");
  const pokemon = nomDe(prise, donnees);
  return prise.etat === "pris" ? t`Déjà capturé · ${pokemon}` : t`À confirmer · ${pokemon}`;
}

function observer(l, sauvage) {
  const {
    journal,
    vu: { equipe, combat },
    lieu,
    donnees,
  } = l;
  if (!journal.actif || !equipe.length) return;
  const cle = lieu?.[0];
  const prises = journal.prises;
  const m = l.zone;
  if (combat) {
    m.absent = 0;
    m.identites = null;
    if (!cle || !sauvage || l.m.sauvage < 2 || m.combat) return;
    const cible = combat.eux[l.m.actifs[1]];
    if (!cible) return;
    m.combat = true;
    const ancienne = prises.get(cle);
    if (ancienne) return { message: t`Capture interdite · ${nom(lieu)} — ${statut(ancienne, donnees)}` };
    const premiere = { etat: "attente", espece: cible.espece, niveau: cible.niveau };
    prises.set(cle, premiere);
    m.essai = { cle, premiere, avant: equipe.map((p) => p.pid), adversaires: combat.eux.slice() };
    return { sauver: true };
  }
  if (m.combat) {
    const identites = equipe.map((p) => p.pid).join(",");
    if (++m.absent < 2 || m.identites !== identites) {
      m.identites = identites;
      return;
    }
    m.combat = false;
    const essai = m.essai;
    m.essai = null;
    if (essai && prises.get(essai.cle) === essai.premiere) {
      // DS fournit le PID adverse. Sur 3DS on contrôle l'espèce et le niveau du nouveau membre.
      const ajouts = equipe.filter((p) => !p.oeuf && !essai.avant.includes(p.pid));
      const p = ajouts[0];
      if (
        ajouts.length === 1 &&
        equipe.length >= essai.avant.length &&
        essai.adversaires.some(
          (e) => e.espece === p.espece && (e.pid == null ? e.niveau === p.niveau : e.pid === p.pid),
        )
      ) {
        prises.set(essai.cle, { etat: "pris", espece: p.espece, niveau: p.niveau, forme: p.forme });
        return { sauver: true, message: t`Capture enregistrée · ${nomDe(p, donnees)}` };
      }
      return { message: t("Résultat à confirmer dans le menu Zones") };
    }
  }
  if (!cle || cle === m.ici) return;
  m.ici = cle;
  return { message: `${nom(lieu)} — ${statut(prises.get(cle), donnees)}` };
}

module.exports = { charger, enregistrer, lieux, disponibilites, observer, nom, statut };
