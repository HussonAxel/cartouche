// Tout ce que la page peut demander à l'appli.
const fs = require("fs");
const path = require("path");
const { dialog, shell, clipboard, app } = require("electron");
const outils = require("../lib/outils.cjs");
const session = require("../lib/session.cjs");
const premierPlan = require("../lib/premier-plan.cjs");
const chemins = require("../lib/chemins.cjs");
const runs = require("../lib/runs.cjs");
const REGLES = require("../lib/regles.json");
const CREDITS = require("../lib/credits.json");
const relance = require("../lib/relance.cjs");
const rom = require("../lib/rom.cjs");
const prereglages = require("../lib/prereglages.cjs");
const codes = require("../lib/codes.cjs");
const options = require("../lib/options.cjs");
const touches = require("../lib/touches.cjs");
const nouveautes = require("../lib/nouveautes.cjs");
const visuels = require("../lib/visuels.cjs");
const favoris = require("../lib/favoris.cjs");
const { t } = require("../lib/langue.cjs");
const { Souci, ecrire, lire } = require("../lib/util.cjs");
const { etat, pousser } = require("./etat.cjs");
const { travail } = require("./messages.cjs");
const { consolesUtiles, leDossier, fDossier, jeux, jeu } = require("./jeux.cjs");
const { ajouterRom, lireDossier, rattraperVisuels } = require("./dossier.cjs");
const {
  nouvelleRun,
  jouer,
  charger,
  batimentsOrigine,
  relancer,
  appliquerGraphismes,
} = require("./parties.cjs");
const { reglerGraphismes } = require("./graphismes.cjs");
const { morts, boss, soins, soinPlus } = require("./compteurs.cjs");
const { marquer, noter, journalZones } = require("./fiche.cjs");
const cadre = require("../lib/cadre.cjs");
const ordre = require("../lib/ordre.cjs");
const {
  fReglages,
  DEFAUTS,
  langueVoulue,
  marquerNouveautesLues,
  FONDS,
  dossierCaptures,
} = require("./reglages.cjs");
const { especes } = require("./defi.cjs");
const { regler } = require("./changements.cjs");
const { EN_JEU, executer } = require("./raccourcis.cjs");
const commun = require("./commun.cjs");

const actions = {
  etat: () => etat(),
  installer: () =>
    travail("Installation des outils", async (a) => {
      for (const c of consolesUtiles()) await outils.installer(a, c);
    }),
  choisirRom: async () => {
    const r = await dialog.showOpenDialog(commun.fen, {
      title: t("Choisis la ROM extraite de ta cartouche"),
      properties: ["openFile"],
      filters: [{ name: t("Jeu 3DS ou DS"), extensions: ["3ds", "cci", "cxi", "nds"] }],
    });
    return r.canceled ? null : ajouterRom(r.filePaths[0]);
  },
  ajouterRom,
  nouvelleRun,
  jouer,
  boutons: (masque) => session.boutons(premierPlan.pid() === session.courante()?.pid ? masque & 0xfff : 0),
  choisirDossier: async () => {
    const r = await dialog.showOpenDialog(commun.fen, {
      title: t("Choisis le dossier où tu ranges tes jeux"),
      defaultPath: leDossier().chemin ?? undefined,
      properties: ["openDirectory"],
    });
    return r.canceled ? null : lireDossier(r.filePaths[0]);
  },
  relireDossier: () => {
    const { chemin } = leDossier();
    if (!chemin) throw new Souci("Choisis d'abord un dossier.");
    return lireDossier(chemin);
  },
  retirerJeu: (cle) => {
    const d = leDossier();
    if (d.chemin) ecrire(fDossier, { ...d, retires: [...new Set([...d.retires, cle])] });
    ecrire(
      chemins.jeux,
      jeux().filter((j) => j.cle !== cle),
    );
    pousser();
  },
  renommer: (id, nom) => {
    nom = String(nom).trim().slice(0, 40);
    if (!nom) throw new Souci("Donne un nom à la run.");
    runs.modifier(id, { nom });
    pousser();
  },
  /** L'ordre des jeux d'une console. Une liste vide rend l'ordre par temps de jeu. */
  ranger: (cles) => {
    if (!Array.isArray(cles) || cles.some((c) => !jeux().some((j) => j.cle === c)))
      throw new Souci("Ce jeu n'existe plus.");
    const r = { ...DEFAUTS, ...lire(fReglages, {}) };
    ecrire(fReglages, { ...r, ordre: cles.length ? ordre.ranger(r.ordre, cles) : [] });
    pousser();
  },
  garder: (id, oui) => {
    runs.modifier(id, { gardee: !!oui });
    pousser();
  },
  sauver: async (n) => {
    if (!Number.isInteger(n) || n < 0 || n > 9) throw new Souci("Emplacement invalide.");
    await session.sauver(n);
  },
  charger,
  morts,
  boss,
  batimentsOrigine,
  relancer,
  journalZones,
  marquer,
  noter,
  /** Écrire dans la fiche demande le clavier : le jeu le reprend quand c'est fini. */
  saisir: (oui) => {
    commun.saisie = !!oui;
    const c = session.courante();
    if (oui) commun.fen.focus();
    else if (c?.pret && !c.menu && !c.fin && commun.fen.isFocused()) cadre.viser();
  },
  soins,
  soinPlus,
  ouvrirRegles: (i) => shell.openExternal([REGLES.source, REGLES.jeux.source][i ? 1 : 0]),
  reprendre: () => session.reprendre(),
  garderDepart: () => {
    const c = session.courante();
    if (!c) throw new Souci("Le jeu n'est pas encore prêt.");
    const r = runs.obtenir(c.run);
    relance.garderDepart(r, rom.famille(r.jeu));
    pousser();
  },
  oublierDepart: (cle) => {
    jeu(cle);
    relance.oublierDepart(cle);
    pousser();
  },
  renommerEtat: (id, n, nom) => {
    runs.renommerEtat(runs.obtenir(id), n, nom);
    pousser();
  },
  leverStrict: (id) => {
    runs.modifier(id, { strict: false, strictLeve: true });
    pousser();
  },
  garderPrereglage: (p) => {
    const id = prereglages.garder(p);
    pousser();
    return id;
  },
  supprimerPrereglage: (id) => {
    prereglages.supprimer(id);
    pousser();
  },
  codePrereglage: ({ nom, options: o }) =>
    codes.ecrireCode({ nom: String(nom || "Préréglage").slice(0, 30), options: options.valider(o) }),
  copier: async (x) => {
    await clipboard.writeText(String(x).slice(0, 5000));
  },
  coller: async () => String(await clipboard.readText()).slice(0, 5000),
  lireCode: (texte) => {
    const c = codes.lireCode(texte);
    const fourni = Object.keys(options.PREREGLAGES).find((k) =>
      options.TOUTES.every((d) => options.PREREGLAGES[k][d.id] === c.options[d.id]),
    );
    const id = fourni ?? prereglages.ajouter(c);
    pousser();
    return { ...c, id };
  },
  reglerTouches: (x) => {
    ecrire(fReglages, { ...DEFAUTS, ...lire(fReglages, {}), touches: touches.completer(x) });
    pousser();
  },
  verifierMaj: () => commun.maj.verifier(),
  nouveautes: () => nouveautes.toutes(langueVoulue()),
  nouveautesLues: () => {
    marquerNouveautesLues();
    pousser();
  },
  installerMaj: () => {
    if (session.courante() || commun.tache) throw new Souci("Termine d'abord ce qui est en cours.");
    return commun.maj.installer();
  },
  choisirFond: async (cle, choix) => {
    jeu(cle);
    if (!FONDS.includes(choix)) throw new Souci("Ce réglage n'existe pas.");
    if (choix === "perso") {
      const captures = dossierCaptures();
      const r = await dialog.showOpenDialog(commun.fen, {
        title: t("Choisis une image"),
        defaultPath: fs.existsSync(captures) ? captures : app.getPath("pictures"),
        properties: ["openFile"],
        filters: [{ name: "Image", extensions: ["png", "jpg", "jpeg", "webp"] }],
      });
      if (r.canceled) return null;
      visuels.choisirPerso(cle, r.filePaths[0]);
    }
    const g = lire(fReglages, {});
    ecrire(fReglages, { ...DEFAUTS, ...g, fonds: { ...g.fonds, [cle]: choix } });
    pousser();
  },
  reglerGraphismes: (cle, choix) => {
    reglerGraphismes(jeu(cle).cle, choix);
    pousser();
  },
  appliquerGraphismes,
  viderSupprimees: () => {
    runs.viderSupprimees();
    pousser();
  },
  rattraperVisuels,
  quitter: () => session.quitter(),
  vitesse: (v) => session.changerVitesse([1, 2, 3].includes(v) ? v : undefined),
  especes: async () => {
    const { jeu: cle, l } = await especes();
    const k = langueVoulue() === "en" ? 1 : 0;
    return {
      jeu: cle,
      l: Object.entries(l)
        .filter(([n]) => !n.includes("-"))
        .map(([n, e]) => ({
          id: Number(n),
          nom: e.n[k],
          total: e.s.reduce((a, b) => a + b, 0),
          legendaire: !!e.l,
        })),
    };
  },
  reglerFavoris: async (x) => {
    ecrire(fReglages, {
      ...DEFAUTS,
      ...lire(fReglages, {}),
      favoris: favoris.valider(x, (await especes()).l),
    });
    pousser();
  },
  regler,
  fermer: () => commun.fen.close(),
  pleinEcran: () => commun.fen.setFullScreen(!commun.fen.isFullScreen()),
  manette: (v) => {
    commun.manette = !!v;
  },
  raccourci: (nom) => {
    if (Object.hasOwn(EN_JEU, nom) && premierPlan.pid() === session.courante()?.pid) executer(nom);
  },
  supprimerRun: (id) => {
    if (session.courante()?.run === id) throw new Souci("Ferme d'abord la partie en cours.");
    runs.supprimer(id);
    pousser();
  },
  restaurerRun: (d) => {
    runs.restaurer(d);
    pousser();
  },
  supprimerEtat: (id, n) => {
    runs.supprimerEtat(runs.obtenir(id), n);
    pousser();
  },
  seed: (id) => runs.obtenir(id).seed,
  ouvrirJournal: async (id) => {
    const f = path.join(runs.dossier(id), "journal-spoilers.log");
    if (!fs.existsSync(f)) throw new Souci("Cette run n'a pas de journal.");
    await shell.openPath(f);
  },
  ouvrirCaptures: async () => {
    fs.mkdirSync(dossierCaptures(), { recursive: true });
    await shell.openPath(dossierCaptures());
  },
  ouvrirCredit: (i) => shell.openExternal(CREDITS[i].lien),
  ouvrirDepot: (i) => shell.openExternal(Object.values(outils.outils)[i].depot),
};

module.exports = { actions };
