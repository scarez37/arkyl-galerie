<?php
// api_ping.php — « quelqu'un est sur le site »
//
// Le site l'appelle à l'ouverture puis toutes les 10 minutes, tant qu'une page d'arkyl.site
// est ouverte et visible (voir la fin d'app.js). Le serveur Render gratuit s'endort après
// 15 minutes sans visite : ces petits appels le réveillent dès l'arrivée d'un visiteur et le
// gardent éveillé pendant qu'on utilise le site. Quand plus personne n'est là, il s'endort.
//
// Réponse vide, sans base de données ni session : le plus léger possible.

header('Cache-Control: no-store');
header('X-Robots-Tag: noindex');
http_response_code(204);
