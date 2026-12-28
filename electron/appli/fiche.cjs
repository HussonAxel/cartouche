// La fiche du Pokémon à côté du jeu : une lecture de la mémoire par seconde.
const path = require("path");
const fs = require("fs");
const runs = require("../lib/runs.cjs");
const rom = require("../lib/rom.cjs");
const chemins = require("../lib/chemins.cjs");
const fvx = require("../lib/fvx.cjs");
const zones = require("../lib/zones.cjs");
const suivi = require("../lib/suivi.cjs");
const session = require("../lib/session.cjs");
const objets = require("../lib/objets.cjs");
const langue = require("../lib/langue.cjs");
const { lire, ecrire, Souci } = require("../lib/util.cjs");
const { generation } = require("../lib/familles.cjs");
const { t } = require("../lib/langue.cjs");
const { jeu } = require("./jeux.cjs");
const { envoyerFiche, pousser } = require("./etat.cjs");
const { direEnJeu } = require("./messages.cjs");
const { soins } = require("./compteurs.cjs");
const { reglesDe, limiteDe, phraseLimite } = require("./defi.cjs");
const { bossBattus } = require("../lib/badges.cjs");

/* ---- Fiche du Pokémon à côté du jeu ---- */
let lecture = null; // { pid, donnees, sur, m, dernier }

async function donneesDe(run) {
  const f = path.join(runs.dossier(run.id), "fiche.json");
  const famille = rom.famille(run.jeu);
  if (run.options && fs.existsSync(f)) return { donnees: lire(f, null), sur: true };
  const o = path.join(chemins.commun, `fiche-zones-${run.jeu}.json`);
  await fvx.ficheOrigine(jeu(run.jeu).chemin, famille, o);
  // Une run créée avant la 1.3.0 n'a pas sa fiche : on garde les noms, et on tait ce qui a pu changer.
  return { donnees: lire(o, null), sur: !run.options };
}

function montrerFiche(l) {
  const vue = suivi.decrire(l.vu, l.donnees, l.sur, l.m, l);
  const cle = JSON.stringify(vue);
  if (cle !== l.dernier) {
    l.dernier = cle;
    envoyerFiche(vue && { jeu: l.jeu, ...vue });
  }
}

/** Note du joueur sur une statistique de l'adversaire : rien, +, − puis =. Gardée pour toute la run. */
function marquer(espece, stat) {
  const f = lecture?.rencontres?.[espece];
  if (!f || ![0, 1, 2, 3, 4, 5].includes(stat)) return;
  f.marques[stat] = (f.marques[stat] + 1) % 4;
  ecrire(lecture.carnet, lecture.rencontres);
  montrerFiche(lecture);
}

/** Note libre sur une espèce adverse, gardée pour toute la run. */
function noter(espece, texte) {
  const f = lecture?.rencontres?.[espece];
  if (!f || typeof texte !== "string") return;
  f.note = texte.trim().slice(0, 80);
  ecrire(lecture.carnet, lecture.rencontres);
  montrerFiche(lecture);
}

/** Un badge de plus : le niveau à ne pas dépasser passe au boss suivant. Une correction faite à la main reste. */
function suivreBadges(run, l) {
  const n = l.badges.filter(Boolean).length;
  if (n === (run.badges ?? 0)) return;
  runs.modifier(run.id, { badges: n });
  const limite = limiteDe(run);
  const battus = bossBattus(l.famille, l.badges);
  if (n < (run.badges ?? 0) || !limite || battus <= limite.rang) return;
  runs.modifier(run.id, { boss: Math.min(limite.total, battus) });
  pousser();
  direEnJeu(phraseLimite(limiteDe(runs.obtenir(run.id))));
}

/** Survival : les soins comptent après le premier combat de dresseur, sans celui du rival. Une run d'avant ce compteur a tout passé. */
const SOINS_COMPTES = 2;

async function lireFiche() {
  const c = session.courante();
  if (!c?.pret || c.menu || c.fin) return;
  if (lecture?.pid !== c.pid) {
    const run = runs.obtenir(c.run);
    lecture = { pid: c.pid, m: suivi.nouvelle(), jeu: run.jeu, famille: rom.famille(run.jeu), dernier: "" };
    envoyerFiche(null);
    const m = await session.memoire(lecture.famille);
    if (!m) {
      lecture = null;
      return;
    }
    lecture.lecteur = m;
    const l = lecture;
    const d = await donneesDe(run);
    let o = null;
    try {
      o =
        generation(l.famille) < 6
          ? objets.deDs(d.donnees.objets)
          : objets.donnees(
              jeu(run.jeu).chemin,
              l.famille,
              path.join(chemins.commun, `objets-${l.famille}.json`),
            );
    } catch (e) {
      console.error("Objets :", e.message);
    }
    Object.assign(l, d, {
      objets: o,
      ironmon: run.options?.ironmon,
      carnet: path.join(runs.dossier(run.id), "rencontres.json"),
      rencontres: lire(path.join(runs.dossier(run.id), "rencontres.json"), {}),
      carte: path.join(runs.dossier(run.id), "lieux.json"),
      lieux: lire(path.join(runs.dossier(run.id), "lieux.json"), {}),
    });
    l.fichierZones = path.join(runs.dossier(run.id), "captures.json");
    l.journal = zones.charger(l.fichierZones, !!run.options?.capturesZone);
    l.zone = {};
    // La fiche n'attend pas les noms de lieux.
    fvx
      .lieux(jeu(run.jeu).chemin, l.famille, path.join(chemins.commun, `cartes-${run.jeu}.json`))
      .then((noms) => {
        l.noms = noms;
        l.cartes = zones.lieux(noms);
        l.disponibles = zones.disponibilites(l.cartes, l.sur ? l.donnees?.sauvages : null);
      })
      .catch((e) => console.error("Lieux :", e.message));
  }
  const l = lecture;
  if (!l?.donnees) return;
  const equipe = await l.lecteur.equipe();
  let combat = null;
  let sac = null;
  try {
    combat = await l.lecteur.combat(equipe, l.donnees);
  } catch {}
  try {
    if (equipe.length) sac = await l.lecteur.sac(!!combat);
  } catch {}
  try {
    // Un combat efface une partie de cette mémoire sur certains jeux : on garde la dernière lecture.
    if (equipe.length && !combat) l.badges = await l.lecteur.badges();
  } catch {}
  let sauvage = false;
  try {
    sauvage = !!combat && (await l.lecteur.sauvage());
    if (l.noms && equipe.length && !combat) {
      // Un nom sans lettre est une carte que le jeu ne nomme pas.
      const nom = l.noms[(await l.lecteur.lieu()) ?? -1];
      if (/\p{L}/u.test(nom?.[0] ?? "")) l.lieu = nom;
    }
  } catch {}
  if (session.courante()?.pid !== l.pid) return;
  const vu = { equipe, combat, sac };
  l.vu = vu;
  if (suivi.rencontrer(l.rencontres, combat, l.m)) ecrire(l.carnet, l.rencontres);
  suivi.noterCoup(combat, l.donnees, l.m);
  if (suivi.noterLieu(l.lieux, l.lieu?.[0], combat, sauvage, l.m)) ecrire(l.carte, l.lieux);
  montrerFiche(l);
  const run = runs.obtenir(c.run);
  if (!run.finie && l.journal) {
    const resultat = zones.observer(l, sauvage);
    if (resultat?.sauver) zones.enregistrer(l.fichierZones, l.journal);
    if (resultat?.message) direEnJeu(resultat.message, resultat.resume);
  }
  if (l.badges) suivreBadges(run, l);
  noterMeneur(run, vu, l);
  // Une run perdue ne compte plus rien : le jeu soigne l'équipe tout seul après une défaite.
  if (suivi.contreDresseur(combat, sauvage, l.m))
    runs.modifier(run.id, { dresseurs: (run.dresseurs ?? SOINS_COMPTES) + 1 });
  const soigne = l.sur && suivi.soigne(vu, l.donnees, l.m);
  if (soigne && l.ironmon === "survie" && !run.finie && (run.dresseurs ?? SOINS_COMPTES) >= SOINS_COMPTES)
    direEnJeu(soins(run.id, 1));
  const tombes = suivi.tombes(vu, l.m, run.tombes ?? []);
  if (tombes.length) {
    const total = (run.morts ?? 0) + tombes.length;
    const finie = suivi.fini(vu) && !!reglesDe(run);
    runs.modifier(run.id, {
      morts: total,
      tombes: [...(run.tombes ?? []), ...tombes.map((p) => p.pid)],
      ...(finie ? { finie: true } : {}),
    });
    pousser();
    direEnJeu(
      finie
        ? "Run terminée"
        : t`${suivi.nomDe(tombes[0], l.donnees)} est K.O. ${langue.compter(total, "mort")}`,
    );
    if (finie)
      setTimeout(() => {
        if (session.courante()?.pid === l.pid) session.ouvrirMenu().catch(() => {});
      }, 3500);
  }
}

/** Pour les statistiques : le Pokémon de tête et son niveau, notés seulement quand ils changent. */
function noterMeneur(run, { equipe }, l) {
  const p = equipe.find((x) => x.pv > 0 && !x.oeuf);
  if (!p || !run.options) return;
  const n = (l.donnees.especes[`${p.espece}-${p.forme ?? 0}`] ?? l.donnees.especes[p.espece])?.n;
  if (!n || (run.meneur?.niveau === p.niveau && run.meneur.n[0] === n[0])) return;
  runs.modifier(run.id, { meneur: { n, niveau: p.niveau } });
}

/** Une lecture par seconde, jamais deux à la fois. */
async function tourFiche(pid) {
  while (session.courante()?.pid === pid) {
    try {
      await lireFiche();
    } catch {}
    await new Promise((r) => setTimeout(r, 1000));
  }
  if (!session.courante()) lecture = null;
}

// L'interface ne fournit jamais un chemin ni une espèce absente du carnet.
function journalZones(id, action, cle, espece, niveau) {
  const c = session.courante();
  const l = lecture;
  if (!c || c.run !== id || c.pid !== l?.pid || !l?.journal || !l.cartes?.size)
    throw new Souci("Carte indisponible. Reprends la partie quelques secondes puis réessaie.");
  const { prises } = l.journal;
  if (action) {
    if (action === "actif" && typeof cle === "boolean") {
      l.journal.actif = cle;
      l.zone = {};
    } else if (l.cartes.has(cle) && l.journal.actif) {
      if (action === "libre") prises.delete(cle);
      else if (action === "rate") prises.set(cle, { etat: "rate" });
      else if (action === "pris" && Number.isInteger(espece) && l.lieux[cle]?.[espece]?.includes(niveau))
        prises.set(cle, { etat: "pris", espece, niveau });
      else throw new Souci("Action inconnue.");
    } else throw new Souci("Action inconnue.");
    zones.enregistrer(l.fichierZones, l.journal);
  }
  const connues = zones.connues(l);
  const pokemon = (espece) => suivi.nomDe({ espece }, l.donnees) || "n° " + espece;
  return {
    actif: l.journal.actif,
    zones: [...l.cartes].map(([cle, paire]) => {
      const prise = prises.get(cle);
      return {
        cle,
        nom: zones.nom(paire),
        ici: l.lieu?.[0] === cle,
        etat: prise?.etat,
        statut: zones.statut(prise, l.donnees),
        niveau: prise?.niveau,
        vus: Object.entries(l.lieux[cle] ?? {}).flatMap(([id, niveaux]) =>
          niveaux.map((niveau) => ({ espece: Number(id), nom: pokemon(id), niveau })),
        ),
        disponibles: l.disponibles.get(cle)?.size ? zones.portraits(l, cle, connues) : [],
      };
    }),
  };
}

module.exports = { marquer, noter, tourFiche, journalZones };
