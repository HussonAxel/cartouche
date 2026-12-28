// Les messages au joueur, dans la page ou par-dessus le jeu, et les opérations longues.
const path = require("path");
const { BrowserWindow, screen } = require("electron");
const { t } = require("../lib/langue.cjs");
const { Souci } = require("../lib/util.cjs");
const { reglages } = require("./reglages.cjs");
const { pousser } = require("./etat.cjs");
const commun = require("./commun.cjs");

const dire = (texte, genre = "info") => {
  if (commun.fen && !commun.fen.isDestroyed())
    commun.fen.webContents.send("message", { texte: t(texte), genre });
};

/** Petit message par-dessus le jeu, dans le style de l'appli. Il ne prend ni le clavier ni la souris. */
let pastille;
let cachePastille;

function direEnJeu(texte, resume) {
  if (!pastille || pastille.isDestroyed()) {
    pastille = new BrowserWindow({
      width: 460,
      height: 90,
      show: false,
      frame: false,
      transparent: true,
      resizable: false,
      focusable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      hasShadow: false,
    });
    pastille.setIgnoreMouseEvents(true);
    pastille.setAlwaysOnTop(true, "screen-saver");
  }
  const { x, y, width } = screen.getDisplayMatching(commun.fen.getBounds()).bounds;
  const largeur = Math.min(width, resume ? 620 : 460);
  const fen = pastille;
  fen.hide();
  fen.setBounds({
    x: x + Math.round((width - largeur) / 2),
    y: y + 14,
    width: largeur,
    height: resume ? 188 : 90,
  });
  clearTimeout(cachePastille);
  fen
    .loadFile(path.join(__dirname, "..", "pastille.html"), {
      query: { texte: t(texte), theme: reglages().theme, resume: resume ? JSON.stringify(resume) : "" },
    })
    .then(() => {
      if (fen.isDestroyed() || fen !== pastille) return;
      fen.showInactive();
      cachePastille = setTimeout(
        () => {
          if (!fen.isDestroyed()) fen.hide();
        },
        resume ? 5200 : 2300,
      );
    })
    .catch(() => {});
}

/** Une fenêtre cachée garde environ 60 Mo : elle est recréée à la prochaine partie. */
function fermerPastille() {
  clearTimeout(cachePastille);
  pastille?.destroy();
  pastille = null;
}

/** Fait une opération longue en affichant où elle en est. Une seule à la fois. */
async function travail(texte, f) {
  if (commun.tache) throw new Souci("Une opération est déjà en cours. Attends qu'elle se termine.");
  commun.tache = { texte, part: null };
  pousser();
  try {
    return await f((x) => {
      commun.tache = x;
      pousser();
    });
  } finally {
    commun.tache = null;
    pousser();
  }
}

module.exports = { dire, direEnJeu, fermerPastille, travail };
