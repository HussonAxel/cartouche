import { useEffect, useMemo, useRef, useState } from "react";
import { LiensRegles } from "./Partie";
import {
  active,
  conflits,
  defaut,
  DEFAUTS,
  IRONMON,
  pourJeu,
  PREREGLAGES,
  reglesIronmon,
  TOUTES,
  type Option,
} from "../electron/lib/catalogue.cjs";
import { agir, pluriel, type Etat, type Jeu, type Options, type Question } from "./pont";
import { t } from "../electron/lib/langue.cjs";

import { Favoris } from "./Favoris";
import { combien } from "../electron/lib/favoris.cjs";
import { EntrerCode, MontrerCode, type Partage } from "./Codes";

const FOURNIS = [
  { id: "leger", nom: "Léger", aide: "Rencontres au hasard" },
  { id: "nuzlocke", nom: "Nuzlocke", aide: "Une capture par zone, limites de niveau, mode strict" },
  { id: "hardcore", nom: "Hardcore", aide: "Dresseurs +30 %" },
  { id: "chaos", nom: "Chaos", aide: "Tout au hasard" },
].map((p) => ({ ...p, options: PREREGLAGES[p.id] }));

const AIDES_IRONMON: Record<string, string> = {
  standard: "Une capture par route, mort définitive.",
  ultimate: "6 Pokémon pour toute la run.",
  kaizo: "Un seul Pokémon à la fois.",
  survie: "Kaizo avec 10 soins.",
};

const egales = (a: Options, b: Options) => TOUTES.every((d) => a[d.id] === b[d.id]);

export function Randomiser({
  etat,
  jeu,
  lancer,
  fermer,
  demander,
}: {
  etat: Etat;
  jeu: Jeu;
  lancer: (prereglage: string, o: Options) => void;
  fermer: () => void;
  demander: (q: Question) => void;
}) {
  const [o, setO] = useState<Options>(
    () => etat.runs.find((r) => r.jeu === jeu.cle && r.options)?.options ?? PREREGLAGES.hardcore,
  );
  const [base, setBase] = useState("");
  const [cat, setCat] = useState("starters");
  const [nommer, setNommer] = useState<{ id?: string; nom: string } | null>(null);
  const cats = useMemo(() => pourJeu(jeu.famille), [jeu.famille]);
  const ironmon = useMemo(
    () => reglesIronmon(jeu.famille).map((p) => ({ ...p, aide: AIDES_IRONMON[p.niveau] })),
    [jeu.famille],
  );
  // Une version à moi d'un préréglage fourni prend sa place dans la liste.
  const fournis = FOURNIS.map((p) => {
    const a = etat.mesPrereglages.find((x) => x.id === p.id);
    return a ? { ...a, aide: t("Ma version") } : p;
  });
  const estFourni = (id?: string) => FOURNIS.some((p) => p.id === id);
  const miens = etat.mesPrereglages
    .filter((p) => !estFourni(p.id))
    .map((p) => ({ ...p, aide: t("Mon préréglage") }));
  const tous = [...fournis, ...ironmon, ...miens];
  const choisi = tous.find((p) => egales(p.options, o));
  const mien = etat.mesPrereglages.find((p) => p.id === choisi?.id);
  const modifie = !choisi && [...fournis, ...etat.mesPrereglages].find((p) => p.id === base);
  const soucis = conflits(o, jeu.famille);
  const c = cats.find((x) => x.id === cat) ?? cats[0];
  const changes = (x: typeof c) =>
    x.options.filter((d) => active(d, o, jeu.famille) && o[d.id] !== defaut(d)).length;
  const n = changes(c);
  const changer = (id: string, v: Options[string]) => setO({ ...o, [id]: v });
  const [partage, setPartage] = useState<Partage | null>(null);
  const [entrer, setEntrer] = useState(false);
  const [favoris, setFavoris] = useState(false);
  const [detail, setDetail] = useState(false);
  const niveau = ironmon.find((p) => p.niveau === o.ironmon);
  const prendre = (p: { id: string; options: Options }) => {
    setO(p.options);
    setBase(p.id);
  };
  const carte = (p: { id: string; nom: string; aide: string; options: Options }, genre: string, i = 1) => (
    <button
      key={p.id}
      role="radio"
      aria-checked={p === choisi}
      data-premier={(choisi ? p === choisi : !i) ? "" : undefined}
      className={"preset p-" + genre}
      onClick={() => prendre(p)}
    >
      <strong>{t(p.nom)}</strong>
      <span>{t(p.aide)}</span>
    </button>
  );
  const partager = async () => {
    const nom = choisi?.nom ?? t("Personnalisé");
    const code = await agir("codePrereglage", { nom, options: o });
    if (typeof code === "string")
      setPartage({
        titre: t`Partager « ${nom} »`,
        aide: t("À coller dans Randomiser, « Entrer un code ». Mêmes réglages, autre hasard."),
        code,
      });
  };

  return (
    <section className="page large">
      <h1>{t("Randomiser")}</h1>
      <div className="presets" role="radiogroup" aria-label={t("Préréglage")}>
        {fournis.map((p, i) => carte(p, p.id, i))}
        <button
          role="radio"
          aria-checked={!!niveau && !miens.includes(choisi as any)}
          data-premier={niveau && niveau === choisi ? "" : undefined}
          className="preset p-ironmon"
          onClick={() => {
            if (!niveau || !ironmon.includes(choisi as any)) prendre(niveau ?? ironmon[0]);
          }}
        >
          <strong>IronMon</strong>
          <span>{t("Quatre difficultés")}</span>
        </button>
        {miens.map((p) => carte(p, "mien"))}
        <button className="preset p-mien" onClick={() => setNommer({ nom: "" })}>
          <strong>{t("Créer le mien")}</strong>
          <span>{t("À partir des réglages affichés")}</span>
        </button>
      </div>
      {niveau && (
        <div className="difficulte">
          <div>
            <h2>{t("Difficulté")}</h2>
            <p>{t(niveau.aide)}</p>
            <LiensRegles />
          </div>
          <div className="barre">
            <div className="segments gauche" role="radiogroup" aria-label={t("Difficulté")}>
              {ironmon.map((p) => (
                <button key={p.id} role="radio" aria-checked={p === niveau} onClick={() => prendre(p)}>
                  {IRONMON[p.niveau]}
                </button>
              ))}
            </div>
            <button
              onClick={() => setFavoris(true)}
            >{t`Mes favoris (${Math.min(etat.reglages.favoris.length, combien(jeu.famille))} sur ${combien(jeu.famille)})`}</button>
          </div>
        </div>
      )}
      <div className="barre fine">
        {modifie && (
          <button
            onClick={() => agir("garderPrereglage", { id: modifie.id, options: o })}
          >{t`Enregistrer dans « ${t(modifie.nom)} »`}</button>
        )}
        {!choisi && <button onClick={() => setNommer({ nom: "" })}>{t("Garder comme nouveau")}</button>}
        {mien && (
          <>
            <button onClick={() => setNommer({ id: mien.id, nom: mien.nom })}>{t("Renommer")}</button>
            {estFourni(mien.id) ? (
              <button
                onClick={() => {
                  agir("supprimerPrereglage", mien.id);
                  setO(PREREGLAGES[mien.id]);
                }}
              >
                {t("Rendre l'original")}
              </button>
            ) : (
              <button
                onClick={() =>
                  demander({
                    titre: t`Supprimer « ${mien.nom} » ?`,
                    texte: t("Tes runs ne changent pas."),
                    oui: t("Supprimer"),
                    faire: () => agir("supprimerPrereglage", mien.id),
                  })
                }
              >
                {t("Supprimer")}
              </button>
            )}
          </>
        )}
        <button
          aria-expanded={detail}
          data-y={detail ? t("Cacher les réglages") : t("Régler en détail")}
          onClick={() => {
            setDetail(!detail);
            if (!detail)
              requestAnimationFrame(() =>
                document.querySelector(".cats")?.scrollIntoView({ block: "start", behavior: "smooth" }),
              );
          }}
        >
          {detail ? t("Cacher les réglages") : t("Régler en détail")}
        </button>
        <button onClick={partager}>{t("Partager un code")}</button>
        <button onClick={() => setEntrer(true)}>{t("Entrer un code")}</button>
        {!choisi && <span>{t("Pas encore gardés.")}</span>}
      </div>
      {detail && (
        <div className="deux cats">
          <ul className="runs" data-pages={t("Catégorie")}>
            {cats.map((x) => {
              const k = changes(x);
              return (
                <li key={x.id}>
                  <button
                    aria-current={x.id === c.id}
                    onFocus={() => setCat(x.id)}
                    onClick={() => setCat(x.id)}
                  >
                    <strong>{t(x.nom)}</strong>
                    {!!k && <span aria-label={pluriel(k, "changement")}>{k}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="reglages" key={c.id}>
            <div className="entete">
              <div>
                <h2>{t(c.nom)}</h2>
                {c.aide && <p>{t(c.aide)}</p>}
              </div>
              <button
                disabled={!n}
                onClick={() =>
                  setO({ ...o, ...Object.fromEntries(c.options.map((d) => [d.id, DEFAUTS[d.id]])) })
                }
              >
                {t("Remettre d'origine")}
              </button>
            </div>
            {c.options
              .filter((d) => active(d, o, jeu.famille))
              .map((d) => (
                <Ligne key={d.id} d={d} v={o[d.id]} changer={(v) => changer(d.id, v)} />
              ))}
          </div>
        </div>
      )}
      <div className="barre fixe">
        <button
          className="fort"
          data-start={t("Jouer")}
          disabled={!!soucis.length}
          onClick={() => lancer(choisi?.nom ?? "Personnalisé", o)}
        >
          {t("Créer la run et jouer")}
        </button>
        <button data-retour onClick={fermer}>
          {t("Retour")}
        </button>
        <p role="status">
          {(soucis[0] && t(soucis[0])) ??
            t`${pluriel(
              cats.reduce((s, x) => s + changes(x), 0),
              "changement",
            )} sur ${jeu.nom}. Préréglage : ${t(choisi?.nom ?? "Personnalisé")}.`}
        </p>
      </div>
      {favoris && (
        <Favoris
          choisis={etat.reglages.favoris}
          jeu={jeu}
          niveau={o.ironmon as string}
          nomNiveau={niveau?.nom.replace("IronMon ", "") ?? ""}
          fermer={() => setFavoris(false)}
        />
      )}
      {partage && <MontrerCode {...partage} fermer={() => setPartage(null)} />}
      {entrer && (
        <EntrerCode
          fermer={() => setEntrer(false)}
          prereglage={(p) => {
            setO(p.options);
            setBase(p.id);
          }}
        />
      )}
      {nommer && (
        <Nommer
          {...nommer}
          fermer={() => setNommer(null)}
          valider={async (nom) => {
            const id = await agir(
              "garderPrereglage",
              nommer.id ? { id: nommer.id, nom } : { nom, options: o },
            );
            if (id) {
              setBase(id);
              setNommer(null);
            }
          }}
        />
      )}
    </section>
  );
}

function Ligne({ d, v, changer }: { d: Option; v: Options[string]; changer: (v: Options[string]) => void }) {
  return (
    <div className={"ligne" + (d.si ? " sous" : "")}>
      <div>
        <strong>{t(d.nom)}</strong>
        {d.aide && <p>{t(d.aide)}</p>}
      </div>
      {d.type === "oui" ? (
        <button role="switch" aria-checked={!!v} aria-label={t(d.nom)} onClick={() => changer(!v)}>
          {v ? t("Oui") : t("Non")}
        </button>
      ) : d.type === "choix" ? (
        <div className="segments" role="radiogroup" aria-label={t(d.nom)}>
          {d.choix!.map(([x, texte]) => (
            <button key={x} role="radio" aria-checked={v === x} onClick={() => changer(x)}>
              {t(texte)}
            </button>
          ))}
        </div>
      ) : (
        <div className="niveau">
          <input
            type="range"
            aria-label={t(d.nom)}
            min={d.min}
            max={d.max}
            step={d.pas}
            value={Number(v)}
            onChange={(e) => changer(Number(e.target.value))}
          />
          <output>
            {d.min! < 0 && Number(v) > 0 ? "+" : ""}
            {String(v)}
            {d.unite}
          </output>
        </div>
      )}
    </div>
  );
}

function Nommer({
  id,
  nom,
  valider,
  fermer,
}: {
  id?: string;
  nom: string;
  valider: (nom: string) => void;
  fermer: () => void;
}) {
  const [v, setV] = useState(nom);
  const d = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    d.current?.showModal();
  }, []);
  return (
    <dialog ref={d} onClose={fermer}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (v.trim()) valider(v);
        }}
      >
        <h2>{id ? t("Renommer le préréglage") : t("Garder ces réglages")}</h2>
        <input
          type="text"
          className="champ"
          aria-label={t("Nom du préréglage")}
          placeholder={t("Exemple : Run vidéo")}
          value={v}
          maxLength={30}
          autoFocus
          onChange={(e) => setV(e.target.value)}
        />
        <div className="barre">
          <button className="fort" disabled={!v.trim()}>
            {t("Garder")}
          </button>
          <button type="button" data-retour onClick={() => d.current?.close()}>
            {t("Annuler")}
          </button>
        </div>
      </form>
    </dialog>
  );
}
