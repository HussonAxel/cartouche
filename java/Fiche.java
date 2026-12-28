// Ce que la fiche du Pokémon affiche en jeu : tout vient de la ROM du joueur, après la randomisation.
import com.uprfvx.romio.gamedata.Evolution;
import com.uprfvx.romio.gamedata.Item;
import com.uprfvx.romio.gamedata.Move;
import com.uprfvx.romio.gamedata.MoveLearnt;
import com.uprfvx.romio.gamedata.Species;
import com.uprfvx.romio.gamedata.Type;
import com.uprfvx.romio.gamedata.basestats.BaseStats;
import com.uprfvx.romio.romhandlers.RomHandler;
import text.N3DSTextHandler;

import java.io.PrintStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

final class Fiche {
    /** Par sorte de jeu (xy, oras, sm, usum) : textes français, puis place des noms de Pokémon, talents, attaques et objets (romentries d'UPR FVX). */
    private record Places(String anglais, String francais, int type, int pokemon, int talents, int attaques) {}
    private static final Map<String, Places> PLACES = Map.of(
        "xy", new Places("a/0/7/4", "a/0/7/5", 0, 80, 34, 13), "oras", new Places("a/0/7/3", "a/0/7/4", 1, 98, 37, 14),
        "sm", new Places("a/0/3/2", "a/0/3/3", 2, 55, 96, 113), "usum", new Places("a/0/3/2", "a/0/3/3", 3, 60, 101, 118));

    static String txt(String s) {
        StringBuilder b = new StringBuilder("\"");
        for (char c : (s == null ? "" : s).toCharArray()) if (c == '"' || c == '\\') b.append('\\').append(c); else if (c < 32) b.append(' '); else b.append(c);
        return b.append('"').toString();
    }
    private static String type(Type t) { return t == null ? "null" : txt(t.name()); }

    /** Français puis anglais, pour les Pokémon, les talents et les attaques. */
    private static List<List<String>> noms3ds(RomHandler rh, Places p) throws Exception {
        var en = Monde.garc(rh, p.anglais, true); var fr = Monde.garc(rh, p.francais, true); List<List<String>> noms = new ArrayList<>();
        for (int place : new int[] {p.pokemon, p.talents, p.attaques}) for (var g : List.of(fr, en)) noms.add(N3DSTextHandler.readTexts(g.getFile(place), true, p.type));
        return noms;
    }
    /** Un même fichier de textes, en français puis en anglais. */
    static List<List<String>> textes3ds(RomHandler rh, String famille, int place) throws Exception {
        Places p = PLACES.get(famille); List<List<String>> l = new ArrayList<>();
        for (String chemin : List.of(p.francais, p.anglais)) l.add(N3DSTextHandler.readTexts(Monde.garc(rh, chemin, true).getFile(place), true, p.type));
        return l;
    }
    /** Une cartouche DS n'a qu'une langue : la même liste sert deux fois. */
    private static List<List<String>> nomsDs(RomHandler rh) {
        List<String> pokemon = new ArrayList<>(), talents = new ArrayList<>(), attaques = new ArrayList<>();
        for (Species s : rh.getSpecies()) poser(pokemon, s == null ? 0 : s.getNumber(), s == null ? "" : minuscules(s.getName()));
        for (int i = 0; i <= rh.highestAbilityIndex(); i++) talents.add(rh.abilityName(i));
        for (Move m : rh.getMoves()) poser(attaques, m == null ? 0 : m.number, m == null ? "" : m.name);
        return List.of(pokemon, pokemon, talents, talents, attaques, attaques);
    }
    /** Jusqu'à HeartGold, les noms sont tout en majuscules : TORTIPOUSS devient Tortipouss. */
    private static String minuscules(String s) {
        if (!s.equals(s.toUpperCase())) return s;
        StringBuilder b = new StringBuilder(); boolean debut = true;
        for (char c : s.toCharArray()) { b.append(debut ? c : Character.toLowerCase(c)); debut = !Character.isLetter(c) && c != '\''; }
        return b.toString();
    }
    private static void poser(List<String> l, int i, String s) { while (l.size() <= i) l.add(""); l.set(i, s); }

    // Après randomisation, regroupe les créneaux et saisons de chaque table sauvage.
    // Les anciennes fiches restent utilisables même sans cette section facultative.
    private static String sauvages(RomHandler rh) {
        try {
            var tables = new java.util.TreeMap<String, java.util.Set<Integer>>();
            for (var zone : rh.getEncounters(rh.hasTimeBasedEncounters())) {
                String lieu = zone.getDisplayName();
                if (lieu == null || lieu.isBlank()) continue;
                var ids = tables.computeIfAbsent(lieu, k -> new java.util.TreeSet<>());
                for (var rencontre : zone) ids.add(rencontre.getSpecies().getBaseNumber());
            }
            var json = new java.util.StringJoiner(",", "{", "}");
            tables.forEach((nom, ids) -> json.add(txt(nom) + ":" + ids));
            return json.toString();
        } catch (RuntimeException e) {
            System.err.println("Tables sauvages indisponibles : " + e.getMessage());
            return "{}";
        }
    }

    static void ecrire(RomHandler rh, String famille, String sortie) throws Exception {
        Places p = PLACES.get(famille); List<List<String>> noms = p == null ? nomsDs(rh) : noms3ds(rh, p);
        try (PrintStream o = new PrintStream(sortie, "UTF-8")) {
            o.print("{\"especes\":{");
            Map<Integer, List<MoveLearnt>> apprises = rh.getMovesLearnt(); boolean suite = false;
            for (Species s : rh.getSpeciesInclFormes()) {
                if (s == null) continue;
                int n = s.getBaseNumber(), f = s.getFormeNumber(); BaseStats b = s.getBaseStats();
                o.print((suite ? ",\n" : "\n") + txt(f == 0 ? "" + n : n + "-" + f) + ":{\"n\":[" + txt(noms.get(0).get(n)) + "," + txt(noms.get(1).get(n)) + "],\"t\":[" + type(s.getPrimaryType(false)) + (s.getSecondaryType(false) == null ? "" : "," + type(s.getSecondaryType(false))) + "]");
                o.print(",\"s\":[" + b.getHp() + "," + b.getAttack() + "," + b.getDefense() + "," + b.getSpatk() + "," + b.getSpdef() + "," + b.getSpeed() + "],\"l\":" + (s.isLegendary() ? 1 : 0));
                o.print(",\"a\":["); String v = "";
                for (MoveLearnt m : apprises.getOrDefault(s.getNumber(), List.of())) { o.print(v + "[" + m.level + "," + m.move + "]"); v = ","; }
                // Seulement la façon d'évoluer : l'espèce obtenue reste une surprise.
                o.print("],\"e\":["); v = "";
                for (Evolution e : s.getEvolutionsFrom()) { o.print(v + (e.getType().usesLevelThreshold() ? "" + e.getExtraInfo() : txt(e.getType().name()))); v = ","; }
                o.print("]}"); suite = true;
            }
            o.print("},\n\"attaques\":{"); suite = false;
            for (Move m : rh.getMoves()) {
                if (m == null) continue;
                o.print((suite ? ",\n" : "\n") + txt("" + m.number) + ":[" + txt(noms.get(4).get(m.number)) + "," + txt(noms.get(5).get(m.number)) + "," + type(m.type) + "," + txt(m.category.name()) + "," + m.power + "," + (int) Math.round(m.hitratio) + "," + m.pp + "]"); suite = true;
            }
            o.print("},\n\"talents\":[");
            for (int i = 0; i < noms.get(2).size(); i++) o.print((i == 0 ? "" : ",") + "[" + txt(noms.get(2).get(i)) + "," + txt(noms.get(3).get(i)) + "]");
            // Les trois starters, dans l'ordre du jeu. L'appli ne les nomme que si ce sont des favoris.
            o.print("],\"starters\":["); suite = false;
            for (Species s : rh.getStarters()) { o.print((suite ? "," : "") + txt(s.getFormeNumber() == 0 ? "" + s.getBaseNumber() : s.getBaseNumber() + "-" + s.getFormeNumber())); suite = true; }
            if (p == null) { o.print("],\"objets\":["); suite = false; for (Item i : rh.getItems()) { o.print((suite ? "," : "") + txt(i == null ? "" : i.getName())); suite = true; } }
            o.print("],\"sauvages\":" + sauvages(rh) + "}\n");
        }
    }
}
