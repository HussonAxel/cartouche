// Pendant une partie : la fiche à côté du jeu, et le menu qui s'ouvre par-dessus avec Échap.
import { useEffect, useState } from "react";
import { plan, planDs } from "../electron/lib/plan.cjs";
import { t } from "../electron/lib/langue.cjs";
import { nomEtat } from "./Sauvegardes";
import { phraseEffacer, type Question } from "./pont";
import { agir, chrono, type Etat, type Fiche, type Reglages } from "./pont";
import { Choix } from "./Choix";
import { memeImage, ReglagesImage } from "./Graphismes";
import { nomBouton, premier } from "./navigation";
import { Zones } from "./Zones";
import { Starter, Tracker } from "./Tracker";

/** Taille de la page : la fiche se place exactement dans le trou laissé par la fenêtre du jeu. */
function useTaille() {
  const lire = () => [innerWidth, innerHeight] as const;
  const [x, setX] = useState(lire);
  useEffect(() => {
    const f = () => setX(lire());
    addEventListener("resize", f);
    return () => removeEventListener("resize", f);
  }, []);
  return x;
}

export function Partie({
  etat,
  regler,
  demander,
  dire,
}: {
  etat: Etat;
  regler: <K extends keyof Reglages>(k: K, v: Reglages[K]) => void;
  demander: (q: Question) => void;
  dire: (x: string) => void;
}) {
  const s = etat.session!;
  const [fiche, setFiche] = useState<Fiche | null>(null);
  const [l, h] = useTaille();
  const p =
    s.console === "ds" ? planDs(l, h, s.disposition, s.fiche, s.inverse) : plan(l, h, s.disposition, s.fiche);
  useEffect(() => {
    window.cartouche.surFiche(setFiche);
  }, []);
  return (
    <div className="partie" data-couche>
      {!s.menu && s.integre && p.fiche && (
        <aside
          style={{
            left: p.fiche.x,
            top: p.fiche.y,
            width: p.fiche.l,
            height: p.fiche.h,
            fontSize: Math.max(11.5, Math.min(p.fiche.l / 31, p.fiche.h / 34)),
          }}
        >
          <Tracker f={fiche} etat={etat} regler={regler} />
        </aside>
      )}
      {(s.menu || !s.integre) && <Menu etat={etat} regler={regler} demander={demander} dire={dire} />}
    </div>
  );
}

/** Les pages des créateurs du défi, en anglais : tout y est, avec les cas particuliers. */
export const LiensRegles = () => (
  <p className="liens">
    {t("Règles complètes :")}{" "}
    <button className="lien" onClick={() => agir("ouvrirRegles", 0)}>
      {t("générales")}
    </button>{" "}
    <button className="lien" onClick={() => agir("ouvrirRegles", 1)}>
      {t("propres à chaque jeu")}
    </button>
  </p>
);

const EMPLACEMENTS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const premierLibre = (pris: { n: number }[]) => EMPLACEMENTS.find((n) => !pris.some((e) => e.n === n)) ?? 1;

/** Les réglages qui changent tout de suite, sans quitter la partie. */
function Parametres({
  etat,
  regler,
  fermer,
}: {
  etat: Etat;
  regler: <K extends keyof Reglages>(k: K, v: Reglages[K]) => void;
  fermer: () => void;
}) {
  const session = etat.session!;
  const { reglages } = etat;
  useEffect(premier, []);
  const run = etat.runs.find((r) => r.id === session.run);
  const enIronmon = !!run?.regles;
  const jeu = etat.jeux.find((j) => j.cle === run?.jeu);
  const [avant] = useState(jeu?.graphismes);
  const ecrans: [string, string][] = [
    ["large", t("Grand et petit")],
    ["cote", t("Côte à côte")],
    ["hybride", session.console === "ds" ? t("L'un sur l'autre") : t("Hybride")],
    ["unique", t("Un seul")],
  ];
  return (
    <>
      <div>
        <h2>{t("Paramètres")}</h2>
        <Choix
          premier
          nom={t("Son")}
          valeur={reglages.son}
          choix={[
            [true, t("Activé")],
            [false, t("Coupé")],
          ]}
          changer={(v) => regler("son", v)}
        />
        <Choix
          nom={t("Volume")}
          valeur={reglages.volume}
          choix={[
            ["faible", t("Faible")],
            ["moyen", t("Moyen")],
            ["fort", t("Fort")],
          ]}
          changer={(v) => regler("volume", v)}
        />
        <Choix
          nom={t("Vitesse")}
          valeur={session.vitesse}
          choix={[
            [1, "x1"],
            [2, "x2"],
            [3, "x3"],
          ]}
          changer={(v) => agir("vitesse", v)}
        />
        <Choix
          nom={t("Écrans du jeu")}
          valeur={session.disposition}
          choix={ecrans}
          changer={(v) => regler("disposition", v)}
        />
        {jeu && <ReglagesImage jeu={jeu} />}
        {enIronmon && (
          <Choix
            nom={t("Fiche du Pokémon")}
            valeur={reglages.fiche}
            choix={[
              [true, t("Affichée")],
              [false, t("Cachée")],
            ]}
            changer={(v) => regler("fiche", v)}
          />
        )}
        {enIronmon && (
          <Choix
            nom={t("Images des Pokémon")}
            valeur={reglages.images}
            choix={[
              ["3d", "3D"],
              ["2d", "2D"],
            ]}
            changer={(v) => regler("images", v)}
          />
        )}
        <div className="barre">
          <button data-retour onClick={fermer}>
            {t("Retour")}
          </button>
          {jeu && avant && !memeImage(avant, jeu.graphismes) && (
            <button
              className="fort"
              data-start={t("Appliquer l'image")}
              onClick={() => agir("appliquerGraphismes")}
            >
              {t("Appliquer l'image")}
            </button>
          )}
        </div>
      </div>
      <Raccourcis />
    </>
  );
}

/** Le menu de pause : l'image figée du jeu derrière, Échap ou B pour reprendre. */
function Menu({
  etat,
  regler,
  demander,
  dire,
}: {
  etat: Etat;
  regler: <K extends keyof Reglages>(k: K, v: Reglages[K]) => void;
  demander: (q: Question) => void;
  dire: (x: string) => void;
}) {
  const s = etat.session!;
  const r = etat.runs.find((x) => x.id === s.run);
  const j = etat.jeux.find((x) => x.cle === r?.jeu);
  const g = etat.reglages;
  const [n, setN] = useState(() => premierLibre(r?.emplacements ?? []));
  const [zones, setZones] = useState(false);
  const [parametres, setParametres] = useState(false);
  const [image] = useState(() => `etat://ecran/${Date.now()}`);
  const [vu, setVu] = useState(false);
  const enregistrer = async () => {
    if (await agir("sauver", n)) dire(t("Partie sauvegardée."));
  };
  const sauvegarder = () =>
    plein
      ? demander({
          titre: t("Remplacer cette sauvegarde ?"),
          texte: `${occupe(n)}. ${t("L'ancienne sera perdue.")}`,
          oui: t("Remplacer"),
          faire: enregistrer,
        })
      : enregistrer();
  const occupe = (x: number) => {
    const e = r?.emplacements.find((y) => y.n === x);
    return !e ? nomEtat(x) : e.nom ? `${x}. ${e.nom}` : nomEtat(x);
  };
  const plein = r?.emplacements.some((e) => e.n === n);
  const relancer = () => {
    const lancer = () => agir("relancer");
    if (r?.finie || (r?.ephemere && !g.prevenir)) return lancer();
    demander({
      titre: t("Lancer une nouvelle tentative ?"),
      texte: r?.ephemere ? phraseEffacer([r.nom]) : t("Cette run est gardée dans Sauvegardes."),
      oui: t("Nouvelle tentative"),
      faire: lancer,
      nePlus: r?.ephemere ? () => regler("prevenir", false) : undefined,
    });
  };
  return (
    <div className="pause">
      <img alt="" src={image} onLoad={() => setVu(true)} style={{ opacity: vu ? undefined : 0 }} />
      {parametres && (
        <div className="boite large-boite parametres">
          <Parametres
            etat={etat}
            regler={regler}
            fermer={() => {
              setParametres(false);
              requestAnimationFrame(premier);
            }}
          />
        </div>
      )}
      {zones && (
        <Zones
          run={s.run}
          fermer={() => {
            setZones(false);
            requestAnimationFrame(premier);
          }}
        />
      )}
      {!parametres && !zones && (
        <div className={"boite" + (r?.regles ? " large-boite" : "")}>
          <div>
            <h2>{r?.finie ? t`${r.nom} est terminée` : r?.nom}</h2>
            {r?.finie && (r.ephemere || r.gardee) && (
              <p className="sort">
                {r.gardee ? t("Gardée dans Sauvegardes.") : t("Effacée en quittant, statistiques gardées.")}
              </p>
            )}
            <div className="menu-jeu">
              {r?.finie && (
                <button className="fort" data-premier onClick={relancer}>
                  {t("Nouvelle tentative")}
                </button>
              )}
              {s.integre && (
                <button
                  className={r?.finie ? undefined : "fort"}
                  data-retour
                  data-premier={r?.finie ? undefined : ""}
                  onClick={() => agir("reprendre")}
                >
                  {t("Reprendre")}
                </button>
              )}
              {r?.finie && (r.ephemere || r.gardee) && (
                <button onClick={() => agir("garder", r.id, !r.gardee)}>
                  {r.gardee ? t("Ne pas garder") : t("Garder cette run")}
                </button>
              )}
              {!r?.finie && r?.options && <button onClick={relancer}>{t("Nouvelle tentative")}</button>}
              <button onClick={() => setZones(true)}>{t("Zones")}</button>
              <button data-y={t("Paramètres")} onClick={() => setParametres(true)}>
                {t("Paramètres")}
              </button>
              <button onClick={() => agir("quitter")}>{t("Retour à l'accueil")}</button>
            </div>
            <div className="compteurs">
              <div>
                <strong>{chrono(s.temps)}</strong>
                <span>{t("Temps de jeu")}</span>
              </div>
              <div>
                <strong>{r?.morts}</strong>
                <span>{(r?.morts ?? 0) > 1 ? t("Morts") : t("Mort")}</span>
              </div>
              <div className="commandes">
                <button
                  aria-label={t("Enlever une mort")}
                  disabled={!r?.morts}
                  onClick={() => agir("morts", s.run, -1)}
                >
                  −1
                </button>
                <button aria-label={t("Ajouter une mort")} onClick={() => agir("morts", s.run, 1)}>
                  {t("+1 mort")}
                </button>
              </div>
            </div>
            {r?.limite && (
              <div className="compteurs">
                <div>
                  <strong>{r.limite.nom ? t`Niveau ${r.limite.niveau}` : t("Terminé")}</strong>
                  <span>
                    {r.limite.nom
                      ? t`Maximum avant ${r.limite.nom}, ${r.limite.lieu.toLowerCase()}`
                      : t("Dernier boss battu")}
                  </span>
                </div>
                <div className="commandes">
                  <button
                    aria-label={t("Revenir au boss précédent")}
                    disabled={!r.limite.rang}
                    onClick={() => agir("boss", s.run, -1)}
                  >
                    −1
                  </button>
                  <button disabled={!r.limite.nom} onClick={() => agir("boss", s.run, 1)}>
                    {t("Boss battu")}
                  </button>
                </div>
              </div>
            )}
            {r?.soins && (
              <div className="compteurs">
                <div>
                  <strong>
                    {r.soins.faits}/{r.soins.max}
                  </strong>
                  <span>{t("Soins au Centre")}</span>
                </div>
                <div className="commandes">
                  <button
                    aria-label={t("Enlever un soin")}
                    disabled={!r.soins.faits}
                    onClick={() => agir("soins", s.run, -1)}
                  >
                    −1
                  </button>
                  <button aria-label={t("Ajouter un soin")} onClick={() => agir("soins", s.run, 1)}>
                    +1
                  </button>
                  <button aria-pressed={r.soins.plus} onClick={() => agir("soinPlus", s.run)}>
                    {t("8e badge")}
                  </button>
                  {r.soins.ligue !== null && (
                    <button aria-pressed={r.soins.ligue} onClick={() => agir("soinPlus", s.run, "ligue")}>
                      {t("Ligue battue")}
                    </button>
                  )}
                </div>
              </div>
            )}
            <div className="commandes">
              <div
                className="segments gauche emplacements"
                data-pages={t("Emplacement")}
                role="radiogroup"
                aria-label={t("Emplacement")}
              >
                {EMPLACEMENTS.map((x) => (
                  <button
                    key={x}
                    role="radio"
                    aria-checked={x === n}
                    className={r?.emplacements.some((e) => e.n === x) ? "plein" : undefined}
                    title={occupe(x)}
                    onClick={() => setN(x)}
                  >
                    {x}
                  </button>
                ))}
              </div>
              <button onClick={sauvegarder}>{t("Sauvegarder")}</button>
              <button disabled={!plein || r?.strict} onClick={() => agir("charger", n)}>
                {t("Charger")}
              </button>
            </div>
            {r?.strict && <p>{t("Mode strict")}</p>}
            {r?.options && (
              <div className="depart">
                <p>
                  {j?.depart
                    ? t("Départ gardé")
                    : t("Sauter l'intro : sauvegarde dans le jeu avant le starter.")}
                </p>
                <div className="commandes">
                  <button
                    onClick={async () => {
                      if (await agir("garderDepart")) dire(t("Départ gardé."));
                    }}
                  >
                    {j?.depart ? t("Remplacer le départ") : t("Garder ce départ")}
                  </button>
                  {j?.depart && <button onClick={() => agir("oublierDepart", j.cle)}>{t("Oublier")}</button>}
                </div>
              </div>
            )}
          </div>
          {r?.regles && (
            <div className="regles">
              {etat.tirage && <Starter x={etat.tirage} />}
              <LiensRegles />
              {r.regles.map((x) => (
                <section key={x.nom}>
                  <h3>{t`Règles ${x.nom}`}</h3>
                  <ul>
                    {x.regles.map((y) => (
                      <li key={y}>{y}</li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Clavier, bouton de manette à tenir avec Select, action. */
const LISTE: [string, number | null, string][] = [
  ["Échap", 9, "Menu du jeu"],
  ["F5", 5, "Sauvegarde rapide"],
  ["F9", 4, "Chargement rapide"],
  ["F6", 3, "Vitesse x1, x2, x3"],
  ["F4", 0, "Pause"],
  ["F3", 1, "Son"],
  ["F8", 2, "Capture"],
  ["F2", 13, "Compter une mort"],
  ["Maj + F2", 12, "Boss battu, limite suivante"],
  ["Maj + F1", 15, "Nouvelle tentative (deux fois)"],
  ["F1", null, "Retour à l'accueil"],
  ["F10", null, "Changer la disposition"],
  ["F7", null, "Inverser les écrans"],
  ["F11", null, "Plein écran"],
];

export const Raccourcis = () => (
  <table>
    <thead>
      <tr>
        <th>{t("En jeu")}</th>
        <th>{t("Clavier")}</th>
        <th>{t("Manette")}</th>
      </tr>
    </thead>
    <tbody>
      {LISTE.map(([k, m, nom]) => (
        <tr key={k}>
          <td>{t(nom)}</td>
          <td>
            <kbd>{t(k)}</kbd>
          </td>
          <td>
            {m !== null && (
              <>
                <kbd>{nomBouton(8)}</kbd> + <kbd>{nomBouton(m)}</kbd>
              </>
            )}
          </td>
        </tr>
      ))}
    </tbody>
  </table>
);
