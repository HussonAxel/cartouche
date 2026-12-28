// Une run = un dossier complet et autonome : mod, sauvegardes du jeu, états, réglages, seed et journal.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const chemins = require("./chemins.cjs");
const { Souci, lire, ecrire, horodatage } = require("./util.cjs");

const dossier = (id) => {
  if (!/^[a-z0-9-]+$/.test(id || "")) throw new Souci("Cette run n'existe pas.");
  return path.join(chemins.runs, id);
};

const fiche = (id) => path.join(dossier(id), "run.json");
const dossierUser = (id) => path.join(dossier(id), "user");
const dossierMod = (id, titre) => path.join(dossierUser(id), "load", "mods", titre);

/** Un état d'Azahar (.cst) ou de melonDS (.mln). Le titre d'un jeu DS est son code de quatre lettres. */
const fichierEtat = (run, n) =>
  path.join(
    dossierUser(run.id),
    "states",
    `${run.titre}.${String(n).padStart(2, "0")}.${run.titre.length === 4 ? "mln" : "cst"}`,
  );

const dossierEtats = (id) => path.join(dossier(id), "emplacements");

function obtenir(id) {
  const r = lire(fiche(id), null);
  if (!r) throw new Souci("Cette run n'existe plus.");
  return r;
}

const enregistrer = (run) => {
  ecrire(fiche(run.id), run);
  return run;
};

const modifier = (id, champs) => enregistrer({ ...obtenir(id), ...champs });

function lister() {
  if (!fs.existsSync(chemins.runs)) return [];
  return fs
    .readdirSync(chemins.runs)
    .filter((d) => fs.existsSync(path.join(chemins.runs, d, "run.json")))
    .map((d) => obtenir(d))
    .sort((a, b) => b.creee - a.creee);
}

function numeroSuivant(cleJeu) {
  const f = path.join(chemins.base, "compteurs.json");
  const c = lire(f, {});
  c[cleJeu] = (c[cleJeu] || 0) + 1;
  ecrire(f, c);
  return c[cleJeu];
}

const nouvelId = (cleJeu, n) =>
  `${cleJeu}-${String(n).padStart(3, "0")}-${crypto.randomBytes(3).toString("hex")}`;

/** Empreinte du mod : liste, taille et contenu de chaque fichier. */
function empreinteMod(id, titre) {
  const racine = dossierMod(id, titre);
  const h = crypto.createHash("sha256");
  const bloc = Buffer.allocUnsafe(1 << 20);
  if (!fs.existsSync(racine)) return "origine";
  for (const f of fs
    .readdirSync(racine, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => path.join(e.parentPath, e.name))
    .sort()) {
    h.update(path.relative(racine, f));
    // Par morceaux : certains fichiers pèsent 480 Mo.
    const fd = fs.openSync(f, "r");
    try {
      for (let n; (n = fs.readSync(fd, bloc)) > 0;) h.update(bloc.subarray(0, n));
    } finally {
      fs.closeSync(fd);
    }
  }
  return h.digest("hex");
}

/* ---- Emplacements ---- 0 = rapide, 1 à 9 = manuels, 10 = reprise automatique. */
const RAPIDE = 0;
const REPRISE = 10;
const metaEtat = (id, n) => path.join(dossierEtats(id), `${n}.json`);
const imageEtat = (id, n) => path.join(dossierEtats(id), `${n}.png`);

function emplacements(run) {
  const r = [];
  for (let n = 0; n <= REPRISE; n++) {
    const m = lire(metaEtat(run.id, n), null);
    if (m && fs.existsSync(fichierEtat(run, n)))
      r.push({ ...m, n, image: fs.existsSync(imageEtat(run.id, n)) });
  }
  return r;
}

/** Refuse tout état qui ne vient pas exactement de cette run et de ce mod. */
function verifierEtat(run, n) {
  const m = lire(metaEtat(run.id, n), null);
  if (!m || !fs.existsSync(fichierEtat(run, n))) throw new Souci("Cet emplacement est vide.");
  if (m.run !== run.id || m.mod !== run.mod)
    throw new Souci("Cette sauvegarde vient d'une autre version randomisée. Elle n'a pas été chargée.");
  return m;
}

function noterEtat(run, n, png) {
  fs.mkdirSync(dossierEtats(run.id), { recursive: true });
  if (png) fs.writeFileSync(imageEtat(run.id, n), png);
  else fs.rmSync(imageEtat(run.id, n), { force: true });
  ecrire(metaEtat(run.id, n), { run: run.id, mod: run.mod, date: Date.now(), temps: run.temps });
}

/** Un nom vide rend le nom d'origine. Une nouvelle sauvegarde au même endroit repart sans nom : l'ancien ne voudrait plus rien dire. */
function renommerEtat(run, n, nom) {
  const m = lire(metaEtat(run.id, n), null);
  if (!m) throw new Souci("Cet emplacement est vide.");
  ecrire(metaEtat(run.id, n), {
    ...m,
    nom:
      String(nom ?? "")
        .trim()
        .slice(0, 40) || undefined,
  });
}

const SUPPRIMES_GARDES = 3;

function supprimerEtat(run, n) {
  const vers = path.join(dossier(run.id), "supprimes", `${horodatage()}_${n}`);
  fs.mkdirSync(vers, { recursive: true });
  for (const f of [fichierEtat(run, n), metaEtat(run.id, n), imageEtat(run.id, n)])
    if (fs.existsSync(f)) fs.renameSync(f, path.join(vers, path.basename(f)));
  const tous = path.dirname(vers);
  for (const d of fs.readdirSync(tous).sort().slice(0, -SUPPRIMES_GARDES))
    fs.rmSync(path.join(tous, d), { recursive: true, force: true });
}

/* ---- Copies de sécurité ---- */
const COPIES_GARDEES = 10;

/** Copie les sauvegardes d'une run avant d'en commencer une autre. La run elle-même reste en place. */
function copier(run) {
  const vers = path.join(chemins.copies, `${horodatage()}_${run.id}`);
  for (const [de, a] of [
    [path.join(dossierUser(run.id), "sdmc"), "sdmc"],
    [path.join(dossierUser(run.id), "saves"), "saves"],
    [path.join(dossierUser(run.id), "states"), "states"],
    [dossierEtats(run.id), "emplacements"],
    [fiche(run.id), "run.json"],
    [path.join(dossier(run.id), "captures.json"), "captures.json"],
    [path.join(dossier(run.id), "lieux.json"), "lieux.json"],
  ])
    if (fs.existsSync(de)) fs.cpSync(de, path.join(vers, a), { recursive: true });
  ecrire(path.join(vers, "copie.json"), { type: "sauvegardes", run: run.id, date: Date.now() });
  const auto = fs
    .readdirSync(chemins.copies)
    .filter((d) => lire(path.join(chemins.copies, d, "copie.json"), {}).type === "sauvegardes")
    .sort();
  for (const d of auto.slice(0, -COPIES_GARDEES))
    fs.rmSync(path.join(chemins.copies, d), { recursive: true, force: true });
}

/**
 * Efface la partie d'une run terminée (environ 500 Mo) et garde de quoi remplir les statistiques.
 * Le dossier des effets graphiques est un lien vers un dossier commun : on retire le lien, jamais son contenu.
 */
function alleger(run) {
  const user = dossierUser(run.id);
  const effets = path.join(user, "shaders");
  if (fs.lstatSync(effets, { throwIfNoEntry: false })?.isSymbolicLink()) fs.unlinkSync(effets);
  for (const d of [user, dossierEtats(run.id), path.join(dossier(run.id), "supprimes")])
    fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  modifier(run.id, { allegee: true, reprise: false });
}

const estIronmon = (options) => !!options?.ironmon && options.ironmon !== "non";

/** Une run IronMon s'efface quand elle est perdue ou remplacée par une autre. Renommée ou gardée exprès, elle reste. */
const estEphemere = (r) => estIronmon(r.options) && !r.allegee && !r.gardee && r.nom === `Run ${r.numero}`;

/** Les runs perdues ou abandonnées d'un jeu, dont il ne faut garder que les statistiques. */
const aAlleger = (cle, liste = lister()) =>
  liste.filter((r) => r.jeu === cle && estEphemere(r) && (r.finie || r.abandonnee));

/** Supprimer = déplacer la run entière dans les copies. Rien n'est effacé. */
function supprimer(id) {
  const run = obtenir(id);
  const nom = `${horodatage()}_${id}`;
  const vers = path.join(chemins.copies, nom);
  fs.mkdirSync(chemins.copies, { recursive: true });
  try {
    fs.renameSync(dossier(id), vers);
  } catch {
    throw new Souci("La run est utilisée par un autre programme. Ferme le jeu et réessaie.");
  }
  ecrire(path.join(vers, "copie.json"), {
    type: "run",
    run: id,
    nom: run.nom,
    jeu: run.jeu,
    date: Date.now(),
  });
}

function supprimees() {
  if (!fs.existsSync(chemins.copies)) return [];
  return fs
    .readdirSync(chemins.copies)
    .map((d) => ({ ...lire(path.join(chemins.copies, d, "copie.json"), {}), dossier: d }))
    .filter((c) => c.type === "run")
    .reverse();
}

/** Efface pour de bon les runs déjà supprimées. C'est la seule action de l'appli qui efface une partie. */
const viderSupprimees = () => {
  for (const c of supprimees())
    fs.rmSync(path.join(chemins.copies, c.dossier), { recursive: true, force: true });
};

function restaurer(nom) {
  const c = supprimees().find((x) => x.dossier === nom);
  if (!c) throw new Souci("Cette copie n'existe plus.");
  if (fs.existsSync(dossier(c.run))) throw new Souci("Cette run existe déjà.");
  fs.mkdirSync(chemins.runs, { recursive: true });
  fs.renameSync(path.join(chemins.copies, nom), dossier(c.run));
  fs.rmSync(path.join(dossier(c.run), "copie.json"), { force: true });
}

module.exports = {
  RAPIDE,
  REPRISE,
  dossier,
  dossierUser,
  dossierMod,
  fichierEtat,
  obtenir,
  enregistrer,
  modifier,
  lister,
  numeroSuivant,
  nouvelId,
  empreinteMod,
  alleger,
  aAlleger,
  estEphemere,
  estIronmon,
  emplacements,
  verifierEtat,
  noterEtat,
  renommerEtat,
  supprimerEtat,
  imageEtat,
  copier,
  supprimer,
  supprimees,
  viderSupprimees,
  restaurer,
};
