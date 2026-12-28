import { useEffect, useState } from "react";
import { t } from "../electron/lib/langue.cjs";
import { agir } from "./pont";
import { premier } from "./navigation";

type Zone = {
  cle: string;
  nom: string;
  ici: boolean;
  etat?: "pris" | "rate" | "attente";
  statut: string;
  niveau?: number;
  vus: { espece: number; nom: string; niveau: number }[];
  disponibles: { image: string; nom: string; connu: boolean; capture: boolean }[];
};
type Journal = { actif: boolean; zones: Zone[] };

export function Zones({ run, fermer }: { run: string; fermer: () => void }) {
  const [journal, setJournal] = useState<Journal>();
  const [choix, choisir] = useState("");
  const [tout, afficherTout] = useState(false);
  const [reveler, montrer] = useState(false);
  const [page, tourner] = useState(0);
  useEffect(() => {
    let ouvert = true;
    agir("journalZones", run).then((j) => {
      if (!ouvert) return;
      if (!j) return fermer();
      setJournal(j);
      requestAnimationFrame(premier);
    });
    return () => {
      ouvert = false;
    };
  }, [run]);
  const modifier = async (...args: unknown[]) => {
    const j = await agir("journalZones", run, ...args);
    if (j) setJournal(j);
  };
  if (!journal)
    return (
      <div className="boite">
        <button data-retour onClick={fermer}>
          {t("Retour")}
        </button>
      </div>
    );
  const liste = journal.zones
    .filter((z) => tout || z.ici || z.etat || z.vus.length)
    .sort(
      (a, b) => Number(b.ici) - Number(a.ici) || a.nom.localeCompare(b.nom, undefined, { numeric: true }),
    );
  const taille = 7;
  const debut = Math.min(page, Math.max(0, Math.ceil(liste.length / taille) - 1)) * taille;
  const lignes = liste.slice(debut, debut + taille);
  const zone = lignes.find((z) => z.cle === choix) ?? lignes[0];
  const changer = (n: number) => {
    tourner(n);
    choisir("");
    montrer(false);
  };
  return (
    <div className="boite zones">
      <div className="zones-entete">
        <h2>{t("Zones")}</h2>
        <button aria-pressed={journal.actif} onClick={() => modifier("actif", !journal.actif)}>
          {journal.actif ? t("Suivi activé") : t("Suivi désactivé")}
        </button>
        <button data-retour onClick={fermer}>
          {t("Retour")}
        </button>
      </div>
      <p>{t("La première rencontre sauvage compte. Les alertes ne bloquent pas les Balls.")}</p>
      <div className="zones-corps">
        <section>
          <div className="commandes">
            <button
              onClick={() => {
                afficherTout(!tout);
                changer(0);
              }}
            >
              {tout ? t("Zones suivies") : t("Toutes les zones")}
            </button>
            {liste.length > taille && (
              <>
                <button
                  aria-label={t("Page précédente")}
                  disabled={!debut}
                  onClick={() => changer(debut / taille - 1)}
                >
                  ‹
                </button>
                <span>
                  {debut / taille + 1} / {Math.ceil(liste.length / taille)}
                </span>
                <button
                  aria-label={t("Page suivante")}
                  disabled={debut + taille >= liste.length}
                  onClick={() => changer(debut / taille + 1)}
                >
                  ›
                </button>
              </>
            )}
          </div>
          {lignes.map((z) => (
            <button
              key={z.cle}
              className="zone-ligne"
              aria-pressed={zone === z}
              data-premier={zone === z ? "" : undefined}
              onClick={() => {
                choisir(z.cle);
                montrer(false);
              }}
            >
              <strong>
                {z.ici && t("Ici") + " · "}
                {z.nom}
              </strong>
              <small>{z.etat || journal.actif ? z.statut : t("Suivi désactivé")}</small>
            </button>
          ))}
          {!zone && <p>{t("Aucune zone suivie pour le moment.")}</p>}
        </section>
        {zone && (
          <section key={zone.cle}>
            <h3>{zone.nom}</h3>
            <strong aria-live="polite">
              {zone.etat || journal.actif ? zone.statut : t("Suivi désactivé")}
              {zone.niveau && ` · ${t("Niv.")} ${zone.niveau}`}
            </strong>
            {journal.actif && (
              <>
                {zone.etat === "attente" && (
                  <p>{t("Envoi au PC, fuite ou K.O. ? Confirme le résultat ci-dessous.")}</p>
                )}
                <div className="commandes">
                  {zone.etat !== "rate" && (
                    <button onClick={() => modifier("rate", zone.cle)}>{t("Rencontre ratée")}</button>
                  )}
                  {zone.etat && (
                    <button onClick={() => modifier("libre", zone.cle)}>
                      {t("Rendre la capture disponible")}
                    </button>
                  )}
                </div>
              </>
            )}
            <h3>{t("Pokémon vus")}</h3>
            {!zone.vus.length && <p>{t("Aucun Pokémon sauvage vu ici.")}</p>}
            <div className="commandes">
              {zone.vus.map((p) => (
                <button
                  key={p.espece + "-" + p.niveau}
                  disabled={!journal.actif}
                  onClick={() => modifier("pris", zone.cle, p.espece, p.niveau)}
                >
                  {journal.actif && t("Marquer capturé") + " · "}
                  {p.nom} {t("Niv.")} {p.niveau}
                </button>
              ))}
            </div>
            {zone.disponibles.length ? (
              <>
                <h3>{t("Espèces disponibles")}</h3>
                {zone.disponibles.some((p) => !p.connu) && (
                  <button aria-pressed={reveler} onClick={() => montrer(!reveler)}>
                    {reveler ? t("Masquer les espèces") : t("Voir les espèces disponibles")}
                  </button>
                )}
                <div className="zone-portraits">
                  {zone.disponibles.map((p) => (
                    <figure key={p.image} className={p.capture ? "prise" : undefined}>
                      <img
                        alt=""
                        src={p.image}
                        loading="lazy"
                        className={p.connu || reveler ? undefined : "ombre"}
                        onError={(e) => {
                          e.currentTarget.hidden = true;
                        }}
                      />
                      <figcaption>{p.connu || reveler ? p.nom : "???"}</figcaption>
                    </figure>
                  ))}
                </div>
              </>
            ) : (
              <p>{t("Liste des espèces indisponible pour cette zone.")}</p>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
