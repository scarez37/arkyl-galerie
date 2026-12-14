<?php
// ===================================================================
// livraison_helper.php — modes de livraison et frais (source unique)
//
// Utilisé par le panier (api_livraison.php : devis affiché au client) ET par le paiement
// (api_stripe_checkout.php) : le prix payé est toujours recalculé ici, jamais lu du navigateur.
//
//   📮 poste      : tarif La Poste selon le poids indiqué par l'artiste et la zone (30 kg maximum)
//   🚌 transport  : compagnie de transport ivoirienne, retrait en gare — 10 % du prix des œuvres
//                   (reversés à l'artiste, qui paie la compagnie au dépôt du colis)
//   🛵 yango      : livraison Yango — seulement si l'œuvre et le client sont dans la même ville ;
//                   le client ne paie que l'œuvre, la course est payée au livreur à l'arrivée
//   🤝 mainpropre : rencontre avec l'artiste (lieu + heure proposés par le client) — gratuit
// ===================================================================

const ARKYL_LIV_MODES          = ['poste', 'transport', 'yango', 'mainpropre'];
const ARKYL_LIV_TRANSPORT_TAUX = 0.10;
const ARKYL_LIV_POSTE_MAX_G    = 30000;   // La Poste (EMS Côte d'Ivoire) : 30 kg par colis au maximum

// Compagnies de transport interurbain de Côte d'Ivoire (+ « Autre » avec le nom saisi par le client)
// Compagnies de car interurbaines (gares d'Adjamé, Yopougon…). « Autre » permet au client d'en saisir une autre.
const ARKYL_LIV_COMPAGNIES = [
    'UTB', 'STIF', 'AVS', 'CTE', 'SBTA', 'UTRACO', 'Sans Frontières', 'Océan', 'MST', 'KTC',
    'Trans Ivoir', 'Bouaké Express', 'STGB',
];

// Communes et quartiers du district d'Abidjan : tous comptent comme « Abidjan » pour Yango
const ARKYL_LIV_ABIDJAN = [
    'abidjan', 'cocody', 'yopougon', 'plateau', 'marcory', 'treichville', 'koumassi', 'port bouet',
    'abobo', 'adjame', 'attecoube', 'bingerville', 'anyama', 'songon', 'riviera', 'angre',
    'deux plateaux', '2 plateaux', 'zone 4', 'bietry', 'williamsville', 'blockhauss',
];

function arkylLivLibelle(string $mode): string {
    return [
        'poste'      => 'La Poste',
        'transport'  => 'Transport en commun',
        'yango'      => 'Yango',
        'mainpropre' => 'Main propre',
    ][$mode] ?? $mode;
}

/** Texte comparable : minuscules, sans accents ni ponctuation (« Bouaké » → « bouake »). */
function arkylLivCle(string $s): string {
    $s = mb_strtolower(trim($s), 'UTF-8');
    $s = strtr($s, [
        'à' => 'a', 'â' => 'a', 'ä' => 'a', 'á' => 'a', 'ã' => 'a', 'ç' => 'c', 'é' => 'e', 'è' => 'e',
        'ê' => 'e', 'ë' => 'e', 'î' => 'i', 'ï' => 'i', 'í' => 'i', 'ô' => 'o', 'ö' => 'o', 'ó' => 'o',
        'õ' => 'o', 'ù' => 'u', 'û' => 'u', 'ü' => 'u', 'ú' => 'u', 'ÿ' => 'y', 'ñ' => 'n', 'œ' => 'oe',
    ]);
    $s = preg_replace('/[^a-z0-9]+/', ' ', $s);
    return trim((string) $s);
}

/** Ville ramenée à une clé : toutes les communes d'Abidjan → « abidjan ». */
function arkylLivVille(string $ville): string {
    $k = arkylLivCle($ville);
    if ($k === '') {
        return '';
    }
    $padded = ' ' . $k . ' ';
    foreach (ARKYL_LIV_ABIDJAN as $c) {
        if (strpos($padded, ' ' . $c . ' ') !== false) {
            return 'abidjan';
        }
    }
    return $k;
}

/** Même ville ? (« Bouaké » = « bouake centre », « Cocody » = « Abidjan ») */
function arkylLivMemeVille(string $a, string $b): bool {
    $ka = arkylLivVille($a);
    $kb = arkylLivVille($b);
    if ($ka === '' || $kb === '') {
        return false;
    }
    if ($ka === $kb) {
        return true;
    }
    return strpos($ka . ' ', $kb . ' ') === 0 || strpos($kb . ' ', $ka . ' ') === 0;
}

/** Zone tarifaire La Poste d'un pays (nom libre, français ou anglais). */
function arkylLivZonePays(string $pays): string {
    $k = arkylLivCle($pays);
    if ($k === '' || in_array($k, ['cote d ivoire', 'cote divoire', 'ivory coast', 'ci', 'rci', 'cote d ivoire ci'], true)) {
        return 'ci';
    }
    static $zones = null;
    if ($zones === null) {
        $zones = [];
        $listes = [
            'uemoa'   => ['benin', 'burkina faso', 'burkina', 'guinee bissau', 'guinea bissau', 'mali', 'niger', 'senegal', 'togo'],
            'afrique' => ['ghana', 'nigeria', 'cameroun', 'cameroon', 'guinee', 'guinea', 'guinee conakry', 'sierra leone', 'liberia',
                'mauritanie', 'mauritania', 'cap vert', 'cape verde', 'maroc', 'morocco', 'algerie', 'algeria', 'tunisie', 'tunisia',
                'libye', 'libya', 'egypte', 'egypt', 'soudan', 'sudan', 'ethiopie', 'ethiopia', 'erythree', 'eritrea', 'djibouti',
                'somalie', 'somalia', 'kenya', 'ouganda', 'uganda', 'tanzanie', 'tanzania', 'rwanda', 'burundi', 'congo',
                'dr congo', 'rd congo', 'congo brazzaville', 'gabon', 'guinee equatoriale', 'equatorial guinea',
                'sao tome et principe', 'sao tome and principe', 'republique centrafricaine', 'centrafrique',
                'central african republic', 'tchad', 'chad', 'angola', 'zambie', 'zambia', 'zimbabwe', 'mozambique', 'malawi',
                'madagascar', 'comores', 'comoros', 'afrique du sud', 'south africa', 'namibie', 'namibia', 'botswana',
                'lesotho', 'eswatini', 'swaziland', 'seychelles', 'maurice', 'mauritius', 'reunion', 'mayotte', 'gambie', 'gambia'],
            'europe'  => ['france', 'belgique', 'belgium', 'suisse', 'switzerland', 'luxembourg', 'allemagne', 'germany',
                'autriche', 'austria', 'italie', 'italy', 'espagne', 'spain', 'portugal', 'pays bas', 'netherlands',
                'royaume uni', 'united kingdom', 'irlande', 'ireland', 'suede', 'sweden', 'norvege', 'norway', 'danemark',
                'denmark', 'finlande', 'finland', 'islande', 'iceland', 'pologne', 'poland', 'tchequie', 'czech republic',
                'slovaquie', 'slovakia', 'hongrie', 'hungary', 'roumanie', 'romania', 'bulgarie', 'bulgaria', 'croatie',
                'croatia', 'serbie', 'serbia', 'grece', 'greece', 'turquie', 'turkey', 'ukraine', 'belarus', 'moldavie',
                'moldova', 'slovenie', 'slovenia', 'macedoine', 'north macedonia', 'albanie', 'albania', 'bosnie',
                'bosnia and herzegovina', 'kosovo', 'montenegro', 'lituanie', 'lithuania', 'lettonie', 'latvia', 'estonie',
                'estonia', 'chypre', 'cyprus', 'malte', 'malta'],
        ];
        foreach ($listes as $zone => $noms) {
            foreach ($noms as $n) {
                $zones[$n] = $zone;
            }
        }
    }
    return $zones[$k] ?? 'international';
}

/** Tarif La Poste (FCFA) pour un poids et une zone ; null au-delà de 30 kg. Même grille que l'appli. */
function arkylLivTarifPoste(int $poidsG, string $zone): ?int {
    if ($poidsG > ARKYL_LIV_POSTE_MAX_G) {
        return null;
    }
    $paliers = [
        [  250,  1000,  2500,  4000,   7500,  10000],
        [  500,  1500,  3500,  6000,  11000,  15000],
        [ 1000,  2500,  5500,  9000,  16000,  22000],
        [ 2000,  3500,  8000, 13000,  24000,  32000],
        [ 3000,  5000, 11000, 18000,  33000,  44000],
        [ 5000,  7000, 15000, 25000,  46000,  62000],
        [10000, 10000, 22000, 36000,  68000,  90000],
        [15000, 13500, 29000, 48000,  88000, 118000],
        [20000, 17000, 36000, 60000, 108000, 145000],
        [30000, 22000, 46000, 76000, 138000, 185000],
    ];
    $idx = ['ci' => 1, 'uemoa' => 2, 'afrique' => 3, 'europe' => 4, 'international' => 5][$zone] ?? 5;
    $poidsG = max(1, $poidsG);
    foreach ($paliers as $p) {
        if ($poidsG <= $p[0]) {
            return $p[$idx];
        }
    }
    return null;
}

/** Nom lisible d'une zone. */
function arkylLivNomZone(string $zone): string {
    return ['ci' => "Côte d'Ivoire", 'uemoa' => 'Zone UEMOA', 'afrique' => 'Afrique', 'europe' => 'Europe',
            'international' => 'International'][$zone] ?? $zone;
}

/**
 * Œuvres d'un panier (un seul artiste) avec ce qu'il faut pour la livraison.
 * $lignes : [[artwork_id, quantity], …] — les œuvres sont relues en base (prix, poids, ville).
 */
function arkylLivOeuvres(PDO $db, array $lignes): array {
    $qte = [];
    foreach ($lignes as $l) {
        $id = (int) ($l['artwork_id'] ?? $l['id'] ?? 0);
        if ($id > 0) {
            $qte[$id] = max(1, min(10, (int) ($l['quantity'] ?? 1)));
        }
    }
    if (!$qte) {
        return [];
    }
    $ids = implode(',', array_keys($qte));   // entiers uniquement
    $rows = $db->query("SELECT id, title, price, image_url, artist_id, artist_name, artist_country, city, country,
                               COALESCE(weight_g, 0) AS weight_g, COALESCE(is_sold, FALSE) AS is_sold, status
                        FROM artworks WHERE id IN ($ids)")->fetchAll(PDO::FETCH_ASSOC);
    foreach ($rows as &$r) {
        $r['artwork_id'] = (int) $r['id'];
        $r['quantity']   = $qte[(int) $r['id']];
        $r['is_sold']    = !empty($r['is_sold']) && $r['is_sold'] !== 'f' && $r['is_sold'] !== '0';
    }
    unset($r);
    return $rows;
}

/**
 * Devis de livraison pour les œuvres d'UN artiste et l'adresse du client.
 * Retourne le sous-total et, pour chaque mode : disponible ?, coût, raison si indisponible.
 */
function arkylLivDevis(array $oeuvres, array $adresse): array {
    $sousTotal = 0;
    $poids = 0;
    $sansPoids = [];
    $villeOeuvre = '';
    $paysOrigine = '';
    foreach ($oeuvres as $o) {
        $q = (int) ($o['quantity'] ?? 1);
        $sousTotal += (float) $o['price'] * $q;
        $w = (int) ($o['weight_g'] ?? 0);
        if ($w <= 0) {
            $sansPoids[] = (string) ($o['title'] ?? 'Œuvre');
        }
        $poids += $w * $q;
        if ($villeOeuvre === '' && trim((string) ($o['city'] ?? '')) !== '') {
            $villeOeuvre = trim((string) $o['city']);
        }
        if ($paysOrigine === '') {
            $paysOrigine = trim((string) ($o['country'] ?? '')) ?: trim((string) ($o['artist_country'] ?? ''));
        }
    }
    $sousTotal = (int) round($sousTotal);
    $villeClient = trim((string) ($adresse['ville'] ?? ''));
    $paysClient  = trim((string) ($adresse['pays'] ?? '')) ?: "Côte d'Ivoire";

    // 📮 La Poste : poids indiqués par l'artiste, zone la plus éloignée entre origine et destination
    $ordre = ['ci', 'uemoa', 'afrique', 'europe', 'international'];
    $zone = $ordre[max(array_search(arkylLivZonePays($paysOrigine ?: "Côte d'Ivoire"), $ordre, true),
                       array_search(arkylLivZonePays($paysClient), $ordre, true))];
    $poste = ['dispo' => false, 'cout' => null, 'poids_g' => $poids, 'zone' => $zone, 'zone_nom' => arkylLivNomZone($zone), 'raison' => ''];
    if ($sansPoids) {
        $poste['raison'] = "Poids non indiqué par l'artiste pour : « " . implode(' », « ', array_slice($sansPoids, 0, 3)) . ' »';
    } elseif ($poids > ARKYL_LIV_POSTE_MAX_G) {
        $poste['raison'] = 'Colis de ' . number_format($poids / 1000, 1, ',', ' ') . " kg : La Poste n'accepte pas plus de 30 kg";
    } else {
        $poste['dispo'] = true;
        $poste['cout']  = arkylLivTarifPoste($poids, $zone);
    }

    // 🛵 Yango : seulement dans la même ville
    $yango = ['dispo' => false, 'cout' => 0, 'raison' => ''];
    if ($villeOeuvre === '') {
        $yango['raison'] = "La ville de l'œuvre n'est pas indiquée";
    } elseif ($villeClient === '') {
        $yango['raison'] = 'Indiquez votre ville dans l\'adresse pour vérifier';
    } elseif (arkylLivZonePays($paysClient) !== 'ci') {
        $yango['raison'] = 'Yango livre seulement en Côte d\'Ivoire, dans la ville de l\'œuvre';
    } elseif (!arkylLivMemeVille($villeOeuvre, $villeClient)) {
        $yango['raison'] = 'Possible seulement dans la même ville : l\'œuvre est à ' . $villeOeuvre . ', vous êtes à ' . $villeClient;
    } else {
        $yango['dispo'] = true;
    }

    // 🚌 Transport en commun : compagnies ivoiriennes, donc destination en Côte d'Ivoire
    $transport = ['dispo' => true, 'cout' => (int) round($sousTotal * ARKYL_LIV_TRANSPORT_TAUX), 'raison' => ''];
    if (arkylLivZonePays($paysClient) !== 'ci') {
        $transport['dispo'] = false;
        $transport['raison'] = 'Les compagnies de transport livrent seulement en Côte d\'Ivoire';
    }

    // Commune d'Abidjan : on l'affiche avec la ville (« Abidjan — Cocody »)
    $villeAffichee = ($villeOeuvre !== '' && arkylLivVille($villeOeuvre) === 'abidjan' && arkylLivCle($villeOeuvre) !== 'abidjan')
        ? 'Abidjan — ' . $villeOeuvre : $villeOeuvre;

    return [
        'sous_total'   => $sousTotal,
        'ville_oeuvre' => $villeAffichee,
        'modes'        => [
            'poste'      => $poste,
            'transport'  => $transport,
            'yango'      => $yango,
            'mainpropre' => ['dispo' => true, 'cout' => 0, 'raison' => ''],
        ],
        'compagnies'   => ARKYL_LIV_COMPAGNIES,
    ];
}

/** Texte saisi nettoyé et raccourci. */
function arkylLivTexte($v, int $max): string {
    $v = trim(strip_tags((string) $v));
    $v = preg_replace('/\s+/u', ' ', $v);
    return mb_substr((string) $v, 0, $max);
}

/** Position GPS « lat,lng » valide, sinon chaîne vide. */
function arkylLivGps($v): string {
    $v = trim((string) $v);
    if (!preg_match('/^(-?\d{1,2}(?:\.\d{1,7})?),\s*(-?\d{1,3}(?:\.\d{1,7})?)$/', $v, $m)) {
        return '';
    }
    if (abs((float) $m[1]) > 90 || abs((float) $m[2]) > 180) {
        return '';
    }
    return $m[1] . ',' . $m[2];
}

/**
 * Contrôle du choix du client au moment de payer. Lève une Exception (message affichable) si
 * quelque chose manque ; sinon retourne [coût, libellé pour Stripe, détails à garder avec la commande].
 */
function arkylLivValiderChoix(string $mode, array $choix, array $adresse, array $devis): array {
    if (!in_array($mode, ARKYL_LIV_MODES, true)) {
        throw new Exception('Choisissez un mode de livraison.');
    }
    $client = [
        'nom'      => arkylLivTexte($adresse['nom'] ?? '', 80),
        'tel'      => arkylLivTexte($adresse['tel'] ?? '', 30),
        'quartier' => arkylLivTexte($adresse['quartier'] ?? '', 80),
        'ville'    => arkylLivTexte($adresse['ville'] ?? '', 60),
        'pays'     => arkylLivTexte($adresse['pays'] ?? '', 40) ?: "Côte d'Ivoire",
        'detail'   => arkylLivTexte($adresse['detail'] ?? '', 150),
    ];
    if ($client['nom'] === '' || $client['tel'] === '' || $client['ville'] === '') {
        throw new Exception('Indiquez votre nom, votre téléphone et votre ville.');
    }
    $info = $devis['modes'][$mode];
    if (empty($info['dispo'])) {
        throw new Exception(arkylLivLibelle($mode) . ' : ' . ($info['raison'] ?: 'indisponible pour ce panier.'));
    }
    $details = ['mode' => $mode, 'client' => $client];
    $cout = (int) ($info['cout'] ?? 0);
    $libelle = arkylLivLibelle($mode);

    if ($mode === 'poste') {
        $details['poids_g'] = (int) $info['poids_g'];
        $details['zone'] = $info['zone'];
        $libelle = 'La Poste — ' . number_format($info['poids_g'] / 1000, 2, ',', ' ') . ' kg, ' . $info['zone_nom'];
    } elseif ($mode === 'transport') {
        $cie = arkylLivTexte($choix['compagnie'] ?? '', 40);
        if ($cie === 'Autre') {
            $cie = arkylLivTexte($choix['compagnie_autre'] ?? '', 60);
            if ($cie === '') {
                throw new Exception('Indiquez le nom de la compagnie de transport.');
            }
        } elseif (!in_array($cie, ARKYL_LIV_COMPAGNIES, true)) {
            throw new Exception('Choisissez la compagnie de transport.');
        }
        $gare = arkylLivTexte($choix['gare'] ?? '', 120);
        if ($gare === '') {
            throw new Exception('Indiquez la gare ou l\'agence où vous retirerez le colis.');
        }
        $details['compagnie'] = $cie;
        $details['gare'] = $gare;
        $libelle = 'Transport en commun (' . $cie . ') — 10 % du prix';
    } elseif ($mode === 'yango') {
        $details['gps'] = arkylLivGps($choix['gps'] ?? '');
    } elseif ($mode === 'mainpropre') {
        $lieu = arkylLivTexte($choix['rdv_lieu'] ?? '', 150);
        if ($lieu === '') {
            throw new Exception('Indiquez le lieu du rendez-vous.');
        }
        $quand = arkylLivDateRdv($choix['rdv_date'] ?? '');
        $details['rdv'] = ['lieu' => $lieu, 'date' => $quand, 'gps' => arkylLivGps($choix['rdv_gps'] ?? '')];
    }
    return [$cout, $libelle, $details];
}

/** Date de rendez-vous valide (dans le futur, au plus 60 jours) → ISO 8601 ; sinon Exception. */
function arkylLivDateRdv($v): string {
    $v = trim((string) $v);
    try {
        if ($v === '') {
            throw new Exception('vide');
        }
        $d = new DateTimeImmutable($v);
    } catch (Throwable $e) {
        throw new Exception('Indiquez le jour et l\'heure du rendez-vous.');
    }
    if ($d->getTimestamp() < time() + 15 * 60) {
        throw new Exception('Le rendez-vous doit être dans le futur.');
    }
    if ($d->getTimestamp() > time() + 60 * 86400) {
        throw new Exception('Choisissez un rendez-vous dans les 60 prochains jours.');
    }
    return $d->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d\TH:i:s\Z');
}

/** Lien Google Maps d'une position « lat,lng » (pour l'artiste et le livreur). */
function arkylLivLienCarte(string $gps): string {
    return $gps !== '' ? 'https://maps.google.com/?q=' . rawurlencode($gps) : '';
}

/**
 * Tables et colonnes de la livraison (créées au premier usage, comme le reste du site) :
 *  • checkout_livraison : choix du client gardé entre le paiement et la création de la commande
 *  • order_rdv          : propositions de rendez-vous « main propre » (lieu, heure, réponse de l'artiste)
 *  • orders.shipping_mode / shipping_details / handover_code / handover_attempts
 */
function arkylLivEnsureTables(PDO $db): void {
    static $done = false;
    if ($done || arkylOnceDone('liv_tables')) {
        return;
    }
    $db->exec("CREATE TABLE IF NOT EXISTS checkout_livraison (
        order_number VARCHAR(255) PRIMARY KEY, details TEXT, created_at TIMESTAMPTZ DEFAULT NOW()
    )");
    $db->exec("CREATE TABLE IF NOT EXISTS order_rdv (
        id SERIAL PRIMARY KEY, order_id INTEGER NOT NULL, lieu TEXT, gps VARCHAR(60), rdv_at TIMESTAMPTZ,
        statut VARCHAR(20) DEFAULT 'proposé', message TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(), answered_at TIMESTAMPTZ
    )");
    $db->exec("CREATE INDEX IF NOT EXISTS order_rdv_order_idx ON order_rdv (order_id)");
    $have = $db->query("SELECT column_name FROM information_schema.columns
                        WHERE table_schema = current_schema() AND table_name = 'orders'")->fetchAll(PDO::FETCH_COLUMN);
    if ($have) {   // la table des commandes existe
        foreach ([
            'shipping_mode'     => 'VARCHAR(20)',
            'shipping_details'  => 'TEXT',
            'handover_code'     => 'VARCHAR(10)',
            'handover_attempts' => 'INTEGER DEFAULT 0',
        ] as $col => $ddl) {
            if (!in_array($col, $have, true)) {
                $db->exec("ALTER TABLE orders ADD COLUMN IF NOT EXISTS $col $ddl");
            }
        }
        arkylOnceMark('liv_tables');   // seulement si la table des commandes existait
    }
    $done = true;
}

/** Mode de livraison d'une commande (anciennes commandes : déduit du libellé). */
function arkylLivModeCommande(array $order): string {
    $m = (string) ($order['shipping_mode'] ?? '');
    if (in_array($m, ARKYL_LIV_MODES, true)) {
        return $m;
    }
    $n = arkylLivCle((string) ($order['shipping_name'] ?? ''));
    if (strpos($n, 'main') !== false) return 'mainpropre';
    if (strpos($n, 'transport') !== false) return 'transport';
    if (strpos($n, 'yango') !== false) return 'yango';
    return 'poste';
}

/** Date d'un rendez-vous lisible (heure d'Abidjan) : « 12/12/2026 à 15h30 ». */
function arkylLivDateLisible(string $iso): string {
    try {
        $d = (new DateTimeImmutable($iso))->setTimezone(new DateTimeZone('Africa/Abidjan'));
        return $d->format('d/m/Y \à H\hi');
    } catch (Throwable $e) {
        return $iso;
    }
}

/** Ce que l'artiste doit faire pour ce mode de livraison (notification et e-mail de nouvelle commande). */
function arkylLivConsigneArtiste(array $details): string {
    $c = $details['client'] ?? [];
    $contact = trim(($c['nom'] ?? '') . (!empty($c['tel']) ? ' — ' . $c['tel'] : ''));
    switch ($details['mode'] ?? '') {
        case 'transport':
            return '🚌 Transport en commun : déposez le colis chez ' . ($details['compagnie'] ?? 'la compagnie')
                . ' (retrait par le client : ' . ($details['gare'] ?? '?') . '), puis envoyez la PHOTO DU REÇU de dépôt dans « Mes ventes ». '
                . 'Les 10 % de frais de transport vous sont reversés. Client : ' . $contact . '.';
        case 'yango':
            return '🛵 Yango : commandez une course Yango vers l\'adresse du client'
                . (!empty($details['gps']) ? ' (position : ' . arkylLivLienCarte($details['gps']) . ')' : '')
                . '. Le client paie la course au livreur à l\'arrivée. Indiquez ensuite « remis au livreur » dans « Mes ventes ». Client : ' . $contact . '.';
        case 'mainpropre':
            $r = $details['rdv'] ?? [];
            return '🤝 Main propre : le client propose de vous rencontrer à « ' . ($r['lieu'] ?? '?') . ' » le '
                . arkylLivDateLisible((string) ($r['date'] ?? '')) . '. Acceptez ou refusez dans « Mes ventes ». Client : ' . $contact . '.';
        default:
            return '📮 La Poste : déposez le colis à La Poste, puis envoyez le numéro de suivi et la PHOTO DU REÇU dans « Mes ventes ». Client : ' . $contact . '.';
    }
}
