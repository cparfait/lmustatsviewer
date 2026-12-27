// Site lmu.cparfait.ovh (vitrine + classements) — socle commun (i18n, thème, en-tête, API, rendu).
// Toute donnée venant des joueurs passe par esc() avant d'entrer dans le DOM.
"use strict";

const I18N = {
  fr: {
    "meta.comboTitleAll": "Classement LMU {course} — toutes classes | LMU Stats Viewer", "meta.comboDescAll": "Meilleurs tours Le Mans Ultimate à {course}, toutes classes : classement communautaire, répartition des temps et écarts par voiture.",
    "meta.lbTitle": "Classements LMU — meilleurs tours Le Mans Ultimate par circuit et classe | LMU Stats Viewer", "meta.lbDesc": "Classements communautaires Le Mans Ultimate (LMU) : meilleurs temps au tour par circuit, classe (Hypercar, LMP2, LMP3, LMGT3), voiture et version du jeu. Chronos lus dans les fichiers du jeu.", "meta.comboTitle": "Classement LMU {course} {class} — meilleurs tours | LMU Stats Viewer", "meta.comboDesc": "Meilleurs tours Le Mans Ultimate à {course} en {class} : classement communautaire, répartition des temps et écarts par voiture.", "meta.pilotTitle": "{name} — fiche pilote LMU | LMU Stats Viewer", "meta.pilotDesc": "Meilleurs tours et positions de {name} dans les classements communautaires Le Mans Ultimate.",
    "su.title": "Setups de la communauté", "su.lead": "Les setups publiés par les pilotes LMU Stats Viewer, voiture par voiture, avec le meilleur tour qu'ils ont signé avec.", "su.privacy": "Un setup n'est publié que sur action du pilote dans l'app (fiche du setup › Partager). Ses notes personnelles et son chemin d'installation ne partent jamais.", "su.soonK": "Disponible dans la 1.2", "su.soonT": "Aucun setup partagé pour l'instant", "su.soonD": "Le partage de setups est arrivé avec la 1.2. Active le partage de classement dans l'app, ouvre la fiche d'un setup et clique sur Partager : le tien sera le premier de cette page.", "su.soon1": "Voiture par voiture, circuit par circuit, avec le meilleur tour signé avec chaque setup.", "su.soon2": "Installé au bon endroit depuis le site, en un clic, avec l'app.", "su.soon3": "Tes notes personnelles ne partent jamais : seul le setup est publié, et seulement si tu le décides.", "su.soonDl": "Installer l'app", "su.soonDiscord": "Être prévenu sur Discord", "su.tests": "Publications d'essai affichées (adresse avec ?tests=1) : elles sont invisibles pour les autres visiteurs.", "su.f.car": "Voiture", "su.f.track": "Circuit", "su.all": "Toutes", "su.allTracks": "Tous", "su.by": "par", "su.versions": "{n} versions", "su.dl1": "1 téléchargement", "su.dls": "{n} téléchargements", "su.openApp": "Ouvrir dans l'app", "su.noAppT": "Rien ne s'est ouvert ?", "su.noAppD": "Les setups de la communauté s'installent uniquement avec LMU Stats Viewer 1.2 ou plus récent, sur ce PC. Installe l'app (gratuite), puis reclique sur le bouton.", "su.openAppTip": "LMU Stats Viewer 1.2 ou plus récent : le setup est enregistré au bon endroit, sous le nom de ton choix.", "su.bestLap": "Meilleur tour signé avec ce setup", "su.gameVer": "Version du jeu", "su.col.setup": "Setup", "su.col.type": "Type", "su.col.dl": "Téléch.", "su.count": "{n} setups", "su.count1": "1 setup", "su.emptyT": "Aucun setup publié pour l'instant", "su.emptyD": "Les setups partagés depuis l'app apparaîtront ici.", "su.hint": "Les setups se récupèrent avec l'app LMU Stats Viewer (gratuite) : le bouton « Ouvrir dans l'app » enregistre le setup au bon endroit, sous le nom de ton choix.",
    "home.title": "Classements communautaires", "home.lead": "Les meilleurs tours des pilotes LMU Stats Viewer, par circuit et par classe. Cliquez sur un temps pour ouvrir le classement complet.", "home.trust": "Chronos lus dans les fichiers du jeu : rien n'est saisi à la main.",
    "su.colSetup": "Setup", "su.colLaps": "Roulé", "su.colAuthor": "Auteur", "su.colDl": "Téléch.",
    "su.laps": "{n} tours", "su.lap1": "1 tour", "su.wet": "pluie {n}", "su.clean": "dont {n} tours propres", "su.lapsTip": "Tours roulés avec ce setup par son auteur, reconnus en piste par l'app",
    "home.me": "Ma fiche pilote", "home.board": "Tous les classements", "home.count": "{n} classements", "home.count1": "1 classement",
    "view.grid": "Par circuit", "view.list": "Liste", "sort.popular": "Plus roulés", "sort.az": "A → Z",
    "mx.legend": "Fréquentation : nombre de pilotes, comparé au classement le plus roulé de la même classe. Un classement est provisoire tant qu'il compte moins de 20 pilotes.", "col.recordCar": "Voiture", "col.recordDriver": "Pilote du record", "col.pop": "Fréquentation", "home.pending": "Provisoire : {n} / 20 pilotes", "home.open": "Classement",
    "nav.share": "Partager mes tours",
    "stat.drivers": "Pilotes", "stat.sessions": "Sessions partagées", "stat.layouts": "Circuits", "stat.layoutsSub": "{n} tracés", "stat.ranked": "Classements",
    "stat.week": "+{n} cette semaine", "stat.rankedSub": "dont {n} à 20 pilotes ou plus", "stat.live": "Mis à jour en direct",
    "drivers": "pilotes", "driver1": "pilote",
    "search": "Rechercher un circuit…", "noResult": "Aucun circuit ne correspond.", "f.reset": "Réinitialiser",
    "how.kicker": "Contribuer", "how.title": "Quatre étapes, et c'est vous qui décidez",
    "how.0t": "Installez l'app", "how.0d": "LMU Stats Viewer, pour Windows 10 et 11. Il lit vos résultats directement dans les fichiers du jeu : rien à saisir.", "how.0cta": "Télécharger l'app",
    "how.1t": "Activez le partage", "how.1d": "Dans l'app, Configuration → Communauté. Vous voyez exactement ce qui part avant de valider.",
    "how.2t": "Roulez", "how.2d": "Après chaque session, votre meilleur tour valide part tout seul. Jamais ceux des autres pilotes.",
    "how.3t": "Comparez", "how.3d": "Votre position sur chaque combo, dans l'app et ici, par classe, par voiture et par version.",
    "privacy": "Rien ne part sans votre accord. Vous apparaissez sous votre nom de pilote LMU, avec votre pays et votre avatar Steam, ou restez anonyme, au choix. Un clic dans l'app efface toutes vos données du serveur.",
    "empty.title": "Les classements s'ouvrent", "empty.text": "Aucun tour partagé pour l'instant. Installez l'app et activez le partage pour être parmi les premiers.",
    "offline": "Le service ne répond pas pour l'instant. Réessayez dans quelques minutes.",
    "maint.title": "Mise à jour en cours", "maint.text": "Le site peut être indisponible quelques instants. Les tours partagés depuis l'app sont conservés et renvoyés automatiquement.", "footer.tagline": "Fait pour la communauté Le Mans Ultimate.", 
    "footer.legal": "Licence MIT · LMU Stats Viewer n'est pas affilié à Studio 397 ni à Le Mans Ultimate. Les temps de référence proviennent d'OhneSpeed, affichés avec crédit.",
    "crumbs": "Classements", "provisional": "Classement provisoire : {n} / 20 pilotes. Les chiffres se stabilisent avec les partages.",
    "kpi.drivers": "Pilotes", "kpi.best": "Meilleur tour", "kpi.p10": "Top 10 %", "kpi.median": "Médiane", "kpi.laps": "Tours valides",
    "hist.title": "Où se situent les pilotes", "hist.sub": "Chaque barre compte les pilotes dont le meilleur tour tombe dans cette tranche de 0,5 s. À gauche les plus rapides, à droite les plus lents.", "hist.fast": "← plus rapide", "hist.slow": "plus lent →", "hist.axisY": "pilotes", "hist.top10": "Top 10 %", "hist.median": "Médiane", "hist.p90": "90 %", "hist.bar": "{n} pilote(s) entre {a} et {b}", "hist.you": "Vous", "me.btn": "Ma position", "me.title": "Votre position", "me.noneFor": "{name}, vous n'avez pas de temps dans ce classement avec ces filtres.", "me.notMe": "Ce n'est pas moi", "me.noTimeHere": "Pas de temps ici", "me.unknown": "Ouvrez ce classement depuis l'app (Classements → Voir sur le site), ou cliquez « C'est moi » sur votre fiche pilote.", "me.set": "C'est moi", "me.pickPh": "Votre nom de pilote LMU…", "me.pickNone": "Aucun pilote de ce nom sur le site (un pilote anonyme n'est pas trouvable par son nom).", "me.saved": "Enregistré : votre ligne sera épinglée en haut des classements.", "me.clear": "Oublier", "me.jump": "Voir ma position", "me.where": "Où vous êtes", "coffee": "Offrir un café",
    "calc.title": "Où se situe votre temps ?", "calc.sub": "Tapez un chrono pour vous placer — l'app le fait toute seule après chaque session.",
    "calc.first": "Meilleur temps", "calc.last": "Dernier", "calc.nth": "{n}ᵉ", "calc.bottom": "Derniers {pct} %", "calc.top": "Top {pct} %", "calc.of": "sur {n} pilotes", "calc.rank": "Position", "calc.gapBest": "Écart au meilleur", "calc.gapMedian": "Écart à la médiane",
    "lg.title": "Comprendre les couleurs", "lg.record": "record du classement", "lg.prov": "record provisoire (moins de 20 pilotes)", "lg.best": "secteur le plus rapide de tous les pilotes", "lg.pop": "Fréquentation : plus la barre est longue, plus le classement compte de pilotes. Sa couleur est celle de la classe ; une barre pleine = le classement le plus fréquenté de cette classe.", "lg.pend": "Barre jaune : classement provisoire, il compte encore moins de 20 pilotes. Elle se remplit jusqu'à 20, puis le classement devient définitif.", "lb.title": "Classement", "lb.sub": "Meilleurs secteurs du classement en violet · anonymat au choix de chaque pilote", "lb.more": "Afficher plus",
    "col.driver": "Pilote", "col.car": "Voiture", "col.time": "Temps", "col.gap": "Écart", "col.version": "Version", "col.date": "Date",
    "byCar.title": "Par voiture", "byCar.sub": "Du meilleur tour (début de barre) à la médiane (trait) de chaque modèle",
    "versions.title": "Versions du jeu", "versions.sub": "Chaque mise à jour et sa BoP ont leur propre classement",
    "brakes.title": "Zones de freinage de la communauté", "brakes.sub": "Là où freinent {n} pilotes, sur leur tour le plus rapide.", "brakes.wait": "Pas encore assez de partages", "brakes.waitD": "{n} pilote sur {min} pour l'instant. Pour participer : version 1.2.1 de l'app au minimum, partage activé, puis un tour propre sur le sec.", "brakes.pick": "Choisissez une classe pour voir ses freinages.", "brakes.corner": "Virage", "brakes.speed": "Vitesse", "brakes.dist": "Distance", "brakes.spread": "Écart", "brakes.spreadTip": "Écart entre les pilotes qui freinent tôt et ceux qui freinent tard",
    "share.title": "Partager cette page", "share.copy": "Copier le lien", "share.copied": "Lien copié",
    "versions.all": "Toutes", "find.ph": "Trouver un pilote dans ce classement…", "find.none": "Aucun pilote de ce nom sur ce combo.", "find.matches": "Résultats : {n}", "search.ph": "Rechercher un pilote…", "search.none": "Aucun pilote trouvé", "search.combos": "{n} combos", "profile.kicker": "Fiche pilote", "profile.sub": "Son meilleur tour et son rang sur chaque combo (toutes versions)", "profile.none": "Pilote introuvable (il est peut-être anonyme).", "profile.positions": "Ses positions par combo", "profile.k.combos": "Combos roulés", "profile.k.ranked": "Définitifs (20+ pilotes)", "profile.k.records": "Records", "profile.k.podiums": "Podiums", "profile.k.best": "Meilleur classement", "col.where": "Où il se situe", "col.gapFirst": "Écart au 1er", "provisional.short": "provisoire ({n}/20)", "col.track": "Circuit", "col.class": "Classe", "col.rank": "Position", "col.top": "Top",
    "f.toggle": "Filtres", "search.open": "Rechercher un pilote", "f.circuit": "Circuit", "f.layout": "Tracé", "f.class": "Classe", "f.car": "Voiture", "f.session": "Session", "f.mode": "Mode", "f.version": "Version", "f.all": "Tous", "f.allF": "Toutes", "f.allClasses": "Toutes les classes", "trk.mod": "Non officiel", "trk.mods": "Circuits non officiels", "trk.modTip": "Un circuit non officiel (mod) est un circuit fait par des joueurs, à installer en plus de ceux du jeu.", "home.allClasses": "Classement du circuit, toutes classes", "f.race": "Course", "f.qualify": "Qualif", "f.practice": "Essais", "f.online": "En ligne", "f.offline": "Hors ligne", "f.latest": "Dernière", "f.several": "Plusieurs",
    "anon": "Pilote {tag}", "notFound": "Ce combo n'a encore aucun tour partagé.", "back": "Retour aux circuits", "latest": "actuelle",
    "f.search": "Rechercher…", "inline.open": "Page du classement", "inline.more": "Voir les {n} pilotes", "col.detail": "Détail", "col.compare": "Comparer", "profile.open": "Voir sa fiche (ses combos, comparés aux vôtres)", "profile.you": "Vous", "profile.vsGap": "Votre écart", "profile.ahead": "Vous êtes devant sur <b>{a} / {n}</b> combos en commun.", "profile.noCommon": "Aucun combo en commun avec vous.", "profile.compare": "Comparer", "cmp.tip": "Comparer avec ce pilote", "cmp.title": "Comparaison de pilotes", "cmp.close": "Fermer", "cmp.gap": "Écart", "cmp.sectors": "Où se fait l'écart", "cmp.detail": "Meilleur tour", "cmp.behind": "{name} perd <b>{gap} s</b> au tour, dont <b>{part} s en {sector}</b>.", "cmp.behindOnly": "{name} perd <b>{gap} s</b> au tour.", "cmp.gains": "En {sector}, c'est l'inverse : <b>{gain} s</b> de mieux.", "cmp.tie": "Même temps au tour.", "cmp.optimal": "Tour idéal (meilleurs secteurs)", "cmp.median": "Rythme médian", "cmp.spread": "Régularité (médian − meilleur)", "cmp.vmax": "Vitesse de pointe", "cmp.tyres": "Pneus", "cmp.session": "Session", "cmp.sessions": "Sessions sur ce combo", "cmp.laps": "Tours valides sur ce combo", "cmp.diffClass": "Classes différentes : écart indicatif.", "cmp.diffVersion": "Versions du jeu différentes ({a} / {b}) : l'équilibrage a pu changer.", "cmp.context": "Contexte", "cmp.with": "Comparer {name} avec…", "cmp.other": "Un autre pilote", "cmp.change": "Choisir un autre pilote", "cmp.noTarget": "Ce pilote n'a pas de temps dans ce classement avec ces filtres.", "cmp.alone": "Seul pilote de ce classement : personne à qui se comparer.", "cmp.you": "vous",
    "nav.features": "Fonctionnalités", "nav.community": "Classements", "nav.setups": "Setups",
    "nav.liveries": "Livrées", "lv.title": "Livrées officielles", "lv.lead": "Nos voitures pour Le Mans Ultimate aux couleurs de l'app, avec Derek et Nina, tes ingénieurs de course, à bord.", "lv.free": "Libres d'utilisation dans tes courses. Chaque voiture ouvre sa fiche sur RaceControl.", "lv.all": "Toutes", "lv.open": "Voir sur RaceControl", "lv.count1": "1 livrée", "lv.count": "{n} livrées", "lv.more": "D'autres voitures arrivent : les livrées sont publiées au fur et à mesure.",
    "nav.screenshots": "Captures", "nav.install": "Installation", "nav.faq": "FAQ", "nav.changelog": "Nouveautés", "nav.download": "Télécharger", "footer.soloTip": "Un mot du développeur", "footer.solo": "Un passionné, seul, le soir après le boulot — et pas développeur de métier. Autant dire qu'il reste des bugs : considérez l'application en tour de rodage. Si vous en croisez un, signalez-le, c'est le plus sûr moyen de le voir disparaître.", "footer.noCookie": "Ce site ne dépose aucun cookie et ne collecte aucune donnée personnelle sur ses visiteurs.", "footer.releases": "Versions", "footer.issues": "Signaler un bug",
  },
  en: {
    "meta.comboTitleAll": "LMU {course} leaderboard — all classes | LMU Stats Viewer", "meta.comboDescAll": "Best Le Mans Ultimate lap times at {course}, all classes: community leaderboard, lap time distribution and gaps by car.",
    "meta.lbTitle": "LMU Leaderboards — Le Mans Ultimate lap times by track & class | LMU Stats Viewer", "meta.lbDesc": "Le Mans Ultimate (LMU) community leaderboards: best lap times by track, class (Hypercar, LMP2, LMP3, LMGT3), car and game version. Times read from the game's own files.", "meta.comboTitle": "LMU {course} {class} leaderboard — best lap times | LMU Stats Viewer", "meta.comboDesc": "Best Le Mans Ultimate lap times at {course} in {class}: community leaderboard, lap time distribution and gaps by car.", "meta.pilotTitle": "{name} — LMU driver profile | LMU Stats Viewer", "meta.pilotDesc": "Best laps and standings of {name} in the Le Mans Ultimate community leaderboards.",
    "su.title": "Community setups", "su.lead": "Setups published by LMU Stats Viewer drivers, car by car, with the best lap they set with them.", "su.privacy": "A setup is only published when the driver does it in the app (setup sheet › Share). Their personal notes and install path are never sent.", "su.soonK": "Available in 1.2", "su.soonT": "No setups shared yet", "su.soonD": "Setup sharing arrived with 1.2. Turn on leaderboard sharing in the app, open a setup and click Share: yours will be the first on this page.", "su.soon1": "Car by car, track by track, with the best lap set with each setup.", "su.soon2": "Installed in the right place from the site in one click, with the app.", "su.soon3": "Your personal notes never leave: only the setup is published, and only if you choose to.", "su.soonDl": "Install the app", "su.soonDiscord": "Get notified on Discord", "su.tests": "Test publications shown (address with ?tests=1): other visitors do not see them.", "su.f.car": "Car", "su.f.track": "Track", "su.all": "All", "su.allTracks": "All", "su.by": "by", "su.versions": "{n} versions", "su.dl1": "1 download", "su.dls": "{n} downloads", "su.openApp": "Open in the app", "su.noAppT": "Nothing opened?", "su.noAppD": "Community setups install only with LMU Stats Viewer 1.2 or later, on this PC. Install the app (free), then click the button again.", "su.openAppTip": "LMU Stats Viewer 1.2 or later: the setup is saved in the right place, under the name you choose.", "su.bestLap": "Best lap set with this setup", "su.gameVer": "Game version", "su.col.setup": "Setup", "su.col.type": "Type", "su.col.dl": "Downloads", "su.count": "{n} setups", "su.count1": "1 setup", "su.emptyT": "No setup published yet", "su.emptyD": "Setups shared from the app will show up here.", "su.hint": "Setups are picked up with the LMU Stats Viewer app (free): the “Open in the app” button saves the setup in the right place, under the name you choose.",
    "home.title": "Community leaderboards", "home.lead": "The best laps of LMU Stats Viewer drivers, by track and class. Click a lap time to open the full leaderboard.", "home.trust": "Times read from the game's own files: nothing is typed in by hand.",
    "su.colSetup": "Setup", "su.colLaps": "Driven", "su.colAuthor": "Author", "su.colDl": "Downl.",
    "su.laps": "{n} laps", "su.lap1": "1 lap", "su.wet": "wet {n}", "su.clean": "including {n} clean laps", "su.lapsTip": "Laps driven with this setup by its author, detected on track by the app",
    "home.me": "My driver page", "home.board": "All leaderboards", "home.count": "{n} leaderboards", "home.count1": "1 leaderboard",
    "view.grid": "By track", "view.list": "List", "sort.popular": "Most driven", "sort.az": "A → Z",
    "mx.legend": "Popularity: number of drivers, compared with the most driven leaderboard of the same class. A leaderboard stays provisional until it has 20 drivers.", "col.recordCar": "Car", "col.recordDriver": "Record holder", "col.pop": "Popularity", "home.pending": "Provisional: {n} / 20 drivers", "home.open": "Leaderboard",
    "nav.share": "Share my laps",
    "stat.drivers": "Drivers", "stat.sessions": "Sessions shared", "stat.layouts": "Tracks", "stat.layoutsSub": "{n} layouts", "stat.ranked": "Leaderboards",
    "stat.week": "+{n} this week", "stat.rankedSub": "{n} with 20+ drivers", "stat.live": "Updated live",
    "drivers": "drivers", "driver1": "driver",
    "search": "Search a track…", "noResult": "No track matches.", "f.reset": "Clear",
    "how.kicker": "Contribute", "how.title": "Four steps, and you stay in control",
    "how.0t": "Install the app", "how.0d": "LMU Stats Viewer, for Windows 10 and 11. It reads your results straight from the game's files: nothing to type in.", "how.0cta": "Download the app",
    "how.1t": "Turn sharing on", "how.1d": "In the app, Settings → Community. You see exactly what is sent before confirming.",
    "how.2t": "Drive", "how.2d": "After each session, your best valid lap is sent automatically. Never the other drivers' laps.",
    "how.3t": "Compare", "how.3d": "Your position on every combo, in the app and here, by class, car and version.",
    "privacy": "Nothing leaves without your consent. You appear under your LMU driver name, with your country and Steam avatar, or stay anonymous, your choice. One click in the app deletes all your data from the server.",
    "empty.title": "The leaderboards are opening", "empty.text": "No laps shared yet. Install the app and turn sharing on to be among the first.",
    "offline": "The service is not responding right now. Please try again in a few minutes.",
    "maint.title": "Update in progress", "maint.text": "The site may be unavailable for a few moments. Laps shared from the app are kept and sent again automatically.", "footer.tagline": "Made for the Le Mans Ultimate community.", 
    "footer.legal": "MIT licence · LMU Stats Viewer is not affiliated with Studio 397 or Le Mans Ultimate. Reference times come from OhneSpeed and are shown with credit.",
    "crumbs": "Leaderboards", "provisional": "Provisional ranking: {n} / 20 drivers. Figures settle as more laps are shared.",
    "kpi.drivers": "Drivers", "kpi.best": "Best lap", "kpi.p10": "Top 10%", "kpi.median": "Median", "kpi.laps": "Valid laps",
    "hist.title": "Where drivers stand", "hist.sub": "Each bar counts the drivers whose best lap falls in that 0.5 s slice. Fastest on the left, slowest on the right.", "hist.fast": "← faster", "hist.slow": "slower →", "hist.axisY": "drivers", "hist.top10": "Top 10%", "hist.median": "Median", "hist.p90": "90%", "hist.bar": "{n} driver(s) between {a} and {b}", "hist.you": "You", "me.btn": "My position", "me.title": "Your position", "me.noneFor": "{name}, you have no time in this leaderboard with these filters.", "me.notMe": "Not me", "me.noTimeHere": "No time here", "me.unknown": "Open this leaderboard from the app (Leaderboards → View on the site), or click “This is me” on your driver profile.", "me.set": "This is me", "me.pickPh": "Your LMU driver name…", "me.pickNone": "No driver by that name on the site (anonymous drivers cannot be found by name).", "me.saved": "Saved: your row will be pinned at the top of leaderboards.", "me.clear": "Forget", "me.jump": "Show my position", "me.where": "Where you stand", "coffee": "Buy me a coffee",
    "calc.title": "Where does your time stand?", "calc.sub": "Type a lap time to place yourself — the app does it automatically after each session.",
    "calc.first": "Fastest time", "calc.last": "Last", "calc.nth": "{n}{sfx}", "calc.bottom": "Bottom {pct}%", "calc.top": "Top {pct}%", "calc.of": "out of {n} drivers", "calc.rank": "Position", "calc.gapBest": "Gap to best", "calc.gapMedian": "Gap to median",
    "lg.title": "What the colours mean", "lg.record": "leaderboard record", "lg.prov": "provisional record (fewer than 20 drivers)", "lg.best": "fastest sector of all drivers", "lg.pop": "Popularity: the longer the bar, the more drivers the leaderboard has. Its colour is the class's; a full bar = the most popular leaderboard of that class.", "lg.pend": "Yellow bar: provisional leaderboard, still fewer than 20 drivers. It fills up to 20, then the leaderboard becomes final.", "lb.title": "Leaderboard", "lb.sub": "Best sectors of the leaderboard in purple · anonymity is each driver's choice", "lb.more": "Show more",
    "col.driver": "Driver", "col.car": "Car", "col.time": "Time", "col.gap": "Gap", "col.version": "Version", "col.date": "Date",
    "byCar.title": "By car", "byCar.sub": "From best lap (start of bar) to median (tick) for each model",
    "versions.title": "Game versions", "versions.sub": "Each update and its BoP get their own leaderboard",
    "brakes.title": "Community braking zones", "brakes.sub": "Where {n} drivers brake, on their fastest lap.", "brakes.wait": "Not enough shared laps yet", "brakes.waitD": "{n} of {min} drivers so far. To take part: app version 1.2.1 or later, sharing on, then one clean lap in the dry.", "brakes.pick": "Pick a class to see its braking zones.", "brakes.corner": "Corner", "brakes.speed": "Speed", "brakes.dist": "Distance", "brakes.spread": "Spread", "brakes.spreadTip": "Gap between drivers who brake early and those who brake late",
    "share.title": "Share this page", "share.copy": "Copy link", "share.copied": "Link copied",
    "versions.all": "All", "find.ph": "Find a driver in this leaderboard…", "find.none": "No driver by that name on this combo.", "find.matches": "Results: {n}", "search.ph": "Search a driver…", "search.none": "No driver found", "search.combos": "{n} combos", "profile.kicker": "Driver profile", "profile.sub": "Their best lap and position on each combo (all versions)", "profile.none": "Driver not found (they may be anonymous).", "profile.positions": "Positions by combo", "profile.k.combos": "Combos driven", "profile.k.ranked": "Final (20+ drivers)", "profile.k.records": "Records", "profile.k.podiums": "Podiums", "profile.k.best": "Best standing", "col.where": "Where they stand", "col.gapFirst": "Gap to P1", "provisional.short": "provisional ({n}/20)", "col.track": "Track", "col.class": "Class", "col.rank": "Position", "col.top": "Top",
    "f.toggle": "Filters", "search.open": "Search a driver", "f.circuit": "Track", "f.layout": "Layout", "f.class": "Class", "f.car": "Car", "f.session": "Session", "f.mode": "Mode", "f.version": "Version", "f.all": "All", "f.allF": "All", "f.allClasses": "All classes", "trk.mod": "Unofficial", "trk.mods": "Unofficial tracks", "trk.modTip": "An unofficial track (mod) is a track made by players, installed on top of the game's own tracks.", "home.allClasses": "Track leaderboard, all classes", "f.race": "Race", "f.qualify": "Qualifying", "f.practice": "Practice", "f.online": "Online", "f.offline": "Offline", "f.latest": "Latest", "f.several": "Several",
    "anon": "Driver {tag}", "notFound": "No lap has been shared on this combo yet.", "back": "Back to tracks", "latest": "current",
    "f.search": "Search…", "inline.open": "Leaderboard page", "inline.more": "See all {n} drivers", "col.detail": "Details", "col.compare": "Compare", "profile.open": "Open their profile (their combos, compared with yours)", "profile.you": "You", "profile.vsGap": "Your gap", "profile.ahead": "You are ahead on <b>{a} / {n}</b> combos in common.", "profile.noCommon": "No combo in common with you.", "profile.compare": "Compare", "cmp.tip": "Compare with this driver", "cmp.title": "Driver comparison", "cmp.close": "Close", "cmp.gap": "Gap", "cmp.sectors": "Where the gap is made", "cmp.detail": "Best lap", "cmp.behind": "{name} loses <b>{gap} s</b> per lap, <b>{part} s of it in {sector}</b>.", "cmp.behindOnly": "{name} loses <b>{gap} s</b> per lap.", "cmp.gains": "In {sector} it's the other way round: <b>{gain} s</b> faster.", "cmp.tie": "Same lap time.", "cmp.optimal": "Ideal lap (best sectors)", "cmp.median": "Median pace", "cmp.spread": "Consistency (median − best)", "cmp.vmax": "Top speed", "cmp.tyres": "Tyres", "cmp.session": "Session", "cmp.sessions": "Sessions on this combo", "cmp.laps": "Valid laps on this combo", "cmp.diffClass": "Different classes: the gap is only indicative.", "cmp.diffVersion": "Different game versions ({a} / {b}): the balance may have changed.", "cmp.context": "Context", "cmp.with": "Compare {name} with…", "cmp.other": "Another driver", "cmp.change": "Choose another driver", "cmp.noTarget": "This driver has no time in this leaderboard with these filters.", "cmp.alone": "Only driver on this leaderboard: nobody to compare with.", "cmp.you": "you",
    "nav.features": "Features", "nav.community": "Leaderboards", "nav.setups": "Setups",
    "nav.liveries": "Liveries", "lv.title": "Official liveries", "lv.lead": "Our Le Mans Ultimate cars in the app's colours, with Derek and Nina, your race engineers, on board.", "lv.free": "Free to use in your races. Each car opens its page on RaceControl.", "lv.all": "All", "lv.open": "View on RaceControl", "lv.count1": "1 livery", "lv.count": "{n} liveries", "lv.more": "More cars are on the way: liveries are published as they are ready.",
    "nav.screenshots": "Screenshots", "nav.install": "Install", "nav.faq": "FAQ", "nav.changelog": "What's new", "nav.download": "Download", "footer.soloTip": "A word from the developer", "footer.solo": "One enthusiast, on his own, in the evenings after work — and not a developer by trade. Which is to say there are bugs left: consider the app on its shakedown lap. Run into one? Report it, that is the surest way to see it gone.", "footer.noCookie": "This site sets no cookies and collects no personal data about its visitors.", "footer.releases": "Releases", "footer.issues": "Report a bug",
  },
  es: {
    "meta.comboTitleAll": "Clasificación LMU {course} — todas las clases | LMU Stats Viewer", "meta.comboDescAll": "Mejores vueltas de Le Mans Ultimate en {course}, todas las clases: clasificación de la comunidad, reparto de tiempos y diferencias por coche.",
    "meta.lbTitle": "Clasificaciones LMU — mejores vueltas de Le Mans Ultimate por circuito y clase | LMU Stats Viewer", "meta.lbDesc": "Clasificaciones de la comunidad de Le Mans Ultimate (LMU): mejores tiempos por vuelta por circuito, clase (Hypercar, LMP2, LMP3, LMGT3), coche y versión del juego. Tiempos leídos de los archivos del juego.", "meta.comboTitle": "Clasificación LMU {course} {class} — mejores vueltas | LMU Stats Viewer", "meta.comboDesc": "Mejores vueltas de Le Mans Ultimate en {course} en {class}: clasificación de la comunidad, reparto de tiempos y diferencias por coche.", "meta.pilotTitle": "{name} — ficha de piloto LMU | LMU Stats Viewer", "meta.pilotDesc": "Mejores vueltas y posiciones de {name} en las clasificaciones de la comunidad de Le Mans Ultimate.",
    "su.title": "Setups de la comunidad", "su.lead": "Los setups publicados por los pilotos de LMU Stats Viewer, coche por coche, con la mejor vuelta que hicieron con ellos.", "su.privacy": "Un setup solo se publica cuando el piloto lo hace en la app (ficha del setup › Compartir). Sus notas personales y su ruta de instalación nunca se envían.", "su.soonK": "Disponible en la 1.2", "su.soonT": "Aún no hay setups compartidos", "su.soonD": "El intercambio de setups llegó con la 1.2. Activa la clasificación compartida en la app, abre un setup y pulsa Compartir: el tuyo será el primero de esta página.", "su.soon1": "Coche por coche, circuito por circuito, con la mejor vuelta hecha con cada setup.", "su.soon2": "Instalado en el sitio correcto desde la web con un clic, con la app.", "su.soon3": "Tus notas personales nunca se envían: solo se publica el setup, y solo si tú lo decides.", "su.soonDl": "Instalar la app", "su.soonDiscord": "Recibir el aviso en Discord", "su.tests": "Publicaciones de prueba visibles (dirección con ?tests=1): los demás visitantes no las ven.", "su.f.car": "Coche", "su.f.track": "Circuito", "su.all": "Todos", "su.allTracks": "Todos", "su.by": "de", "su.versions": "{n} versiones", "su.dl1": "1 descarga", "su.dls": "{n} descargas", "su.openApp": "Abrir en la app", "su.noAppT": "¿No se abrió nada?", "su.noAppD": "Los setups de la comunidad solo se instalan con LMU Stats Viewer 1.2 o posterior, en este PC. Instala la app (gratis) y vuelve a pulsar el botón.", "su.openAppTip": "LMU Stats Viewer 1.2 o posterior: el setup se guarda en el sitio correcto, con el nombre que elijas.", "su.bestLap": "Mejor vuelta hecha con este setup", "su.gameVer": "Versión del juego", "su.col.setup": "Setup", "su.col.type": "Tipo", "su.col.dl": "Descargas", "su.count": "{n} setups", "su.count1": "1 setup", "su.emptyT": "Aún no hay setups publicados", "su.emptyD": "Los setups compartidos desde la app aparecerán aquí.", "su.hint": "Los setups se descargan con la app LMU Stats Viewer (gratis): el botón «Abrir en la app» guarda el setup en el sitio correcto, con el nombre que elijas.",
    "home.title": "Clasificaciones de la comunidad", "home.lead": "Las mejores vueltas de los pilotos de LMU Stats Viewer, por circuito y por clase. Haz clic en un tiempo para abrir la clasificación completa.", "home.trust": "Tiempos leídos de los archivos del juego: nada se introduce a mano.",
    "su.colSetup": "Setup", "su.colLaps": "Rodado", "su.colAuthor": "Autor", "su.colDl": "Descargas",
    "su.laps": "{n} vueltas", "su.lap1": "1 vuelta", "su.wet": "lluvia {n}", "su.clean": "de ellas {n} vueltas limpias", "su.lapsTip": "Vueltas rodadas con este setup por su autor, detectadas en pista por la app",
    "home.me": "Mi ficha de piloto", "home.board": "Todas las clasificaciones", "home.count": "{n} clasificaciones", "home.count1": "1 clasificación",
    "view.grid": "Por circuito", "view.list": "Lista", "sort.popular": "Más rodados", "sort.az": "A → Z",
    "mx.legend": "Participación: número de pilotos, comparado con la clasificación más rodada de la misma clase. Una clasificación es provisional mientras tenga menos de 20 pilotos.", "col.recordCar": "Coche", "col.recordDriver": "Piloto del récord", "col.pop": "Participación", "home.pending": "Provisional: {n} / 20 pilotos", "home.open": "Clasificación",
    "nav.share": "Compartir mis vueltas",
    "stat.drivers": "Pilotos", "stat.sessions": "Sesiones compartidas", "stat.layouts": "Circuitos", "stat.layoutsSub": "{n} trazados", "stat.ranked": "Clasificaciones",
    "stat.week": "+{n} esta semana", "stat.rankedSub": "{n} con 20+ pilotos", "stat.live": "Actualizado en directo",
    "drivers": "pilotos", "driver1": "piloto",
    "search": "Buscar un circuito…", "noResult": "Ningún circuito coincide.", "f.reset": "Limpiar",
    "how.kicker": "Contribuir", "how.title": "Cuatro pasos, y tú decides",
    "how.0t": "Instala la app", "how.0d": "LMU Stats Viewer, para Windows 10 y 11. Lee tus resultados directamente de los archivos del juego: nada que introducir.", "how.0cta": "Descargar la app",
    "how.1t": "Activa el uso compartido", "how.1d": "En la app, Configuración → Comunidad. Ves exactamente lo que se envía antes de confirmar.",
    "how.2t": "Rueda", "how.2d": "Tras cada sesión, tu mejor vuelta válida se envía sola. Nunca las de los demás pilotos.",
    "how.3t": "Compara", "how.3d": "Tu posición en cada combo, en la app y aquí, por clase, coche y versión.",
    "privacy": "Nada sale sin tu consentimiento. Apareces con tu nombre de piloto de LMU, tu país y tu avatar de Steam, o permaneces anónimo, tú eliges. Un clic en la app borra todos tus datos del servidor.",
    "empty.title": "Las clasificaciones se abren", "empty.text": "Todavía no hay vueltas compartidas. Instala la app y activa el uso compartido para estar entre los primeros.",
    "offline": "El servicio no responde por ahora. Inténtalo de nuevo en unos minutos.",
    "maint.title": "Actualización en curso", "maint.text": "El sitio puede no estar disponible durante unos instantes. Las vueltas compartidas desde la app se conservan y se reenvían automáticamente.", "footer.tagline": "Hecho para la comunidad de Le Mans Ultimate.", 
    "footer.legal": "Licencia MIT · LMU Stats Viewer no está afiliado a Studio 397 ni a Le Mans Ultimate. Los tiempos de referencia proceden de OhneSpeed y se muestran con su crédito.",
    "crumbs": "Clasificaciones", "provisional": "Clasificación provisional: {n} / 20 pilotos. Las cifras se estabilizan con más vueltas compartidas.",
    "kpi.drivers": "Pilotos", "kpi.best": "Mejor vuelta", "kpi.p10": "Top 10 %", "kpi.median": "Mediana", "kpi.laps": "Vueltas válidas",
    "hist.title": "Dónde están los pilotos", "hist.sub": "Cada barra cuenta los pilotos cuya mejor vuelta cae en esa franja de 0,5 s. A la izquierda los más rápidos, a la derecha los más lentos.", "hist.fast": "← más rápido", "hist.slow": "más lento →", "hist.axisY": "pilotos", "hist.top10": "Top 10 %", "hist.median": "Mediana", "hist.p90": "90 %", "hist.bar": "{n} piloto(s) entre {a} y {b}", "hist.you": "Tú", "me.btn": "Mi posición", "me.title": "Tu posición", "me.noneFor": "{name}, no tienes tiempo en esta clasificación con estos filtros.", "me.notMe": "No soy yo", "me.noTimeHere": "Sin tiempo aquí", "me.unknown": "Abre esta clasificación desde la app (Clasificaciones → Ver en el sitio), o pulsa «Soy yo» en tu ficha de piloto.", "me.set": "Soy yo", "me.pickPh": "Tu nombre de piloto LMU…", "me.pickNone": "Ningún piloto con ese nombre en el sitio (un piloto anónimo no se puede buscar por nombre).", "me.saved": "Guardado: tu fila quedará fijada arriba de las clasificaciones.", "me.clear": "Olvidar", "me.jump": "Ver mi posición", "me.where": "Dónde estás", "coffee": "Invítame a un café",
    "calc.title": "¿Dónde queda tu tiempo?", "calc.sub": "Escribe un tiempo para situarte — la app lo hace sola tras cada sesión.",
    "calc.first": "Mejor tiempo", "calc.last": "Último", "calc.nth": "{n}.º", "calc.bottom": "Últimos {pct} %", "calc.top": "Top {pct} %", "calc.of": "de {n} pilotos", "calc.rank": "Posición", "calc.gapBest": "Diferencia con el mejor", "calc.gapMedian": "Diferencia con la mediana",
    "lg.title": "Qué significan los colores", "lg.record": "récord de la clasificación", "lg.prov": "récord provisional (menos de 20 pilotos)", "lg.best": "sector más rápido de todos los pilotos", "lg.pop": "Participación: cuanto más larga la barra, más pilotos tiene la clasificación. Su color es el de la clase; una barra llena = la clasificación más concurrida de esa clase.", "lg.pend": "Barra amarilla: clasificación provisional, aún con menos de 20 pilotos. Se llena hasta 20 y entonces la clasificación pasa a ser definitiva.", "lb.title": "Clasificación", "lb.sub": "Mejores sectores de la clasificación en violeta · anonimato a elección de cada piloto", "lb.more": "Ver más",
    "col.driver": "Piloto", "col.car": "Coche", "col.time": "Tiempo", "col.gap": "Diferencia", "col.version": "Versión", "col.date": "Fecha",
    "byCar.title": "Por coche", "byCar.sub": "De la mejor vuelta (inicio de la barra) a la mediana (marca) de cada modelo",
    "versions.title": "Versiones del juego", "versions.sub": "Cada actualización y su BoP tienen su propia clasificación",
    "brakes.title": "Zonas de frenada de la comunidad", "brakes.sub": "Dónde frenan {n} pilotos, en su vuelta más rápida.", "brakes.wait": "Aún no hay suficientes vueltas compartidas", "brakes.waitD": "{n} de {min} pilotos por ahora. Para participar: versión 1.2.1 de la app o posterior, compartir activado y una vuelta limpia en seco.", "brakes.pick": "Elige una clase para ver sus frenadas.", "brakes.corner": "Curva", "brakes.speed": "Velocidad", "brakes.dist": "Distancia", "brakes.spread": "Margen", "brakes.spreadTip": "Diferencia entre los pilotos que frenan pronto y los que frenan tarde",
    "share.title": "Compartir esta página", "share.copy": "Copiar el enlace", "share.copied": "Enlace copiado",
    "versions.all": "Todas", "find.ph": "Buscar un piloto en esta clasificación…", "find.none": "Ningún piloto con ese nombre en este combo.", "find.matches": "Resultados: {n}", "search.ph": "Buscar un piloto…", "search.none": "Ningún piloto encontrado", "search.combos": "{n} combos", "profile.kicker": "Ficha del piloto", "profile.sub": "Su mejor vuelta y su posición en cada combo (todas las versiones)", "profile.none": "Piloto no encontrado (quizá sea anónimo).", "profile.positions": "Sus puestos por combinación", "profile.k.combos": "Combinaciones rodadas", "profile.k.ranked": "Definitivas (20+ pilotos)", "profile.k.records": "Récords", "profile.k.podiums": "Podios", "profile.k.best": "Mejor clasificación", "col.where": "Dónde se sitúa", "col.gapFirst": "Diferencia con el 1.º", "provisional.short": "provisional ({n}/20)", "col.track": "Circuito", "col.class": "Clase", "col.rank": "Posición", "col.top": "Top",
    "f.toggle": "Filtros", "search.open": "Buscar un piloto", "f.circuit": "Circuito", "f.layout": "Trazado", "f.class": "Clase", "f.car": "Coche", "f.session": "Sesión", "f.mode": "Modo", "f.version": "Versión", "f.all": "Todos", "f.allF": "Todas", "f.allClasses": "Todas las clases", "trk.mod": "No oficial", "trk.mods": "Circuitos no oficiales", "trk.modTip": "Un circuito no oficial (mod) es un circuito hecho por jugadores, que se instala además de los del juego.", "home.allClasses": "Clasificación del circuito, todas las clases", "f.race": "Carrera", "f.qualify": "Clasificación", "f.practice": "Libres", "f.online": "En línea", "f.offline": "Sin conexión", "f.latest": "Última", "f.several": "Varias",
    "anon": "Piloto {tag}", "notFound": "Nadie ha compartido todavía una vuelta en este combo.", "back": "Volver a los circuitos", "latest": "actual",
    "f.search": "Buscar…", "inline.open": "Página de la clasificación", "inline.more": "Ver los {n} pilotos", "col.detail": "Detalle", "col.compare": "Comparar", "profile.open": "Ver su ficha (sus combos, comparados con los tuyos)", "profile.you": "Tú", "profile.vsGap": "Tu diferencia", "profile.ahead": "Vas por delante en <b>{a} / {n}</b> combos en común.", "profile.noCommon": "Ningún combo en común contigo.", "profile.compare": "Comparar", "cmp.tip": "Comparar con este piloto", "cmp.title": "Comparación de pilotos", "cmp.close": "Cerrar", "cmp.gap": "Diferencia", "cmp.sectors": "Dónde se hace la diferencia", "cmp.detail": "Mejor vuelta", "cmp.behind": "{name} pierde <b>{gap} s</b> por vuelta, <b>{part} s de ellos en {sector}</b>.", "cmp.behindOnly": "{name} pierde <b>{gap} s</b> por vuelta.", "cmp.gains": "En {sector} es al revés: <b>{gain} s</b> más rápido.", "cmp.tie": "Mismo tiempo por vuelta.", "cmp.optimal": "Vuelta ideal (mejores sectores)", "cmp.median": "Ritmo mediano", "cmp.spread": "Regularidad (mediana − mejor)", "cmp.vmax": "Velocidad punta", "cmp.tyres": "Neumáticos", "cmp.session": "Sesión", "cmp.sessions": "Sesiones en este combo", "cmp.laps": "Vueltas válidas en este combo", "cmp.diffClass": "Clases distintas: la diferencia es orientativa.", "cmp.diffVersion": "Versiones del juego distintas ({a} / {b}): el equilibrio puede haber cambiado.", "cmp.context": "Contexto", "cmp.with": "Comparar a {name} con…", "cmp.other": "Otro piloto", "cmp.change": "Elegir otro piloto", "cmp.noTarget": "Este piloto no tiene tiempo en esta clasificación con estos filtros.", "cmp.alone": "Único piloto de esta clasificación: nadie con quien compararse.", "cmp.you": "tú",
    "nav.features": "Funciones", "nav.community": "Clasificaciones", "nav.setups": "Setups",
    "nav.liveries": "Decoraciones", "lv.title": "Decoraciones oficiales", "lv.lead": "Nuestros coches de Le Mans Ultimate con los colores de la app, con Derek y Nina, tus ingenieros de carrera, a bordo.", "lv.free": "De uso libre en tus carreras. Cada coche abre su ficha en RaceControl.", "lv.all": "Todas", "lv.open": "Ver en RaceControl", "lv.count1": "1 decoración", "lv.count": "{n} decoraciones", "lv.more": "Llegarán más coches: las decoraciones se publican a medida que están listas.",
    "nav.screenshots": "Capturas", "nav.install": "Instalación", "nav.faq": "Preguntas", "nav.changelog": "Novedades", "nav.download": "Descargar", "footer.soloTip": "Unas palabras del desarrollador", "footer.solo": "Un aficionado, solo, por las noches después del trabajo — y que no es programador de profesión. O sea que quedan bugs: considera que la aplicación está en vuelta de reconocimiento. Si te encuentras con uno, avísame: es la forma más segura de que desaparezca.", "footer.noCookie": "Este sitio no instala cookies ni recoge datos personales de sus visitantes.", "footer.releases": "Versiones", "footer.issues": "Informar de un fallo",
  },
  de: {
    "meta.comboTitleAll": "LMU-Rangliste {course} — alle Klassen | LMU Stats Viewer", "meta.comboDescAll": "Beste Le-Mans-Ultimate-Rundenzeiten auf {course}, alle Klassen: Community-Rangliste, Zeitverteilung und Abstände pro Auto.",
    "meta.lbTitle": "LMU-Ranglisten — Le-Mans-Ultimate-Rundenzeiten nach Strecke und Klasse | LMU Stats Viewer", "meta.lbDesc": "Community-Ranglisten für Le Mans Ultimate (LMU): beste Rundenzeiten nach Strecke, Klasse (Hypercar, LMP2, LMP3, LMGT3), Auto und Spielversion. Zeiten aus den Dateien des Spiels.", "meta.comboTitle": "LMU-Rangliste {course} {class} — beste Rundenzeiten | LMU Stats Viewer", "meta.comboDesc": "Beste Le-Mans-Ultimate-Rundenzeiten auf {course} in der Klasse {class}: Community-Rangliste, Zeitverteilung und Abstände pro Auto.", "meta.pilotTitle": "{name} — LMU-Fahrerprofil | LMU Stats Viewer", "meta.pilotDesc": "Beste Runden und Platzierungen von {name} in den Community-Ranglisten von Le Mans Ultimate.",
    "su.title": "Setups der Community", "su.lead": "Von LMU-Stats-Viewer-Fahrern veröffentlichte Setups, Auto für Auto, mit der Bestzeit, die sie damit gefahren sind.", "su.privacy": "Ein Setup wird nur veröffentlicht, wenn der Fahrer es in der App tut (Setup-Blatt › Teilen). Seine persönlichen Notizen und sein Installationspfad werden nie gesendet.", "su.soonK": "Verfügbar ab 1.2", "su.soonT": "Noch keine Setups geteilt", "su.soonD": "Setups teilen gibt es seit der 1.2. Aktiviere in der App das Ranglisten-Teilen, öffne ein Setup und klicke auf Teilen: Deins ist das erste auf dieser Seite.", "su.soon1": "Auto für Auto, Strecke für Strecke, mit der Bestzeit, die mit jedem Setup gefahren wurde.", "su.soon2": "Mit einem Klick von der Website am richtigen Ort installiert – mit der App.", "su.soon3": "Deine persönlichen Notizen bleiben bei dir: Nur das Setup wird veröffentlicht, und nur wenn du es willst.", "su.soonDl": "App installieren", "su.soonDiscord": "Auf Discord benachrichtigt werden", "su.tests": "Test-Veröffentlichungen eingeblendet (Adresse mit ?tests=1): Andere Besucher sehen sie nicht.", "su.f.car": "Auto", "su.f.track": "Strecke", "su.all": "Alle", "su.allTracks": "Alle", "su.by": "von", "su.versions": "{n} Versionen", "su.dl1": "1 Download", "su.dls": "{n} Downloads", "su.openApp": "In der App öffnen", "su.noAppT": "Nichts geöffnet?", "su.noAppD": "Community-Setups lassen sich nur mit LMU Stats Viewer 1.2 oder neuer auf diesem PC installieren. Installiere die App (kostenlos) und klicke dann erneut auf den Knopf.", "su.openAppTip": "LMU Stats Viewer 1.2 oder neuer: Das Setup wird am richtigen Ort gespeichert, unter dem Namen deiner Wahl.", "su.bestLap": "Bestzeit mit diesem Setup", "su.gameVer": "Spielversion", "su.col.setup": "Setup", "su.col.type": "Typ", "su.col.dl": "Downloads", "su.count": "{n} Setups", "su.count1": "1 Setup", "su.emptyT": "Noch kein Setup veröffentlicht", "su.emptyD": "Aus der App geteilte Setups erscheinen hier.", "su.hint": "Setups holst du dir mit der App LMU Stats Viewer (kostenlos): Der Knopf „In der App öffnen“ speichert das Setup am richtigen Ort, unter dem Namen deiner Wahl.",
    "home.title": "Community-Ranglisten", "home.lead": "Die besten Runden der LMU-Stats-Viewer-Fahrer, nach Strecke und Klasse. Klicke auf eine Zeit, um die ganze Rangliste zu öffnen.", "home.trust": "Rundenzeiten aus den Dateien des Spiels: nichts wird von Hand eingetragen.",
    "su.colSetup": "Setup", "su.colLaps": "Gefahren", "su.colAuthor": "Autor", "su.colDl": "Downloads",
    "su.laps": "{n} Runden", "su.lap1": "1 Runde", "su.wet": "Regen {n}", "su.clean": "davon {n} saubere Runden", "su.lapsTip": "Mit diesem Setup von seinem Autor gefahrene Runden, von der App auf der Strecke erkannt",
    "home.me": "Meine Fahrerseite", "home.board": "Alle Ranglisten", "home.count": "{n} Ranglisten", "home.count1": "1 Rangliste",
    "view.grid": "Nach Strecke", "view.list": "Liste", "sort.popular": "Meistgefahren", "sort.az": "A → Z",
    "mx.legend": "Beteiligung: Anzahl der Fahrer, verglichen mit der meistgefahrenen Rangliste derselben Klasse. Eine Rangliste bleibt vorläufig, bis sie 20 Fahrer hat.", "col.recordCar": "Auto", "col.recordDriver": "Rekordhalter", "col.pop": "Beteiligung", "home.pending": "Vorläufig: {n} / 20 Fahrer", "home.open": "Rangliste",
    "nav.share": "Meine Runden teilen",
    "stat.drivers": "Fahrer", "stat.sessions": "Geteilte Sessions", "stat.layouts": "Strecken", "stat.layoutsSub": "{n} Varianten", "stat.ranked": "Ranglisten",
    "stat.week": "+{n} diese Woche", "stat.rankedSub": "davon {n} mit 20+ Fahrern", "stat.live": "Live aktualisiert",
    "drivers": "Fahrer", "driver1": "Fahrer",
    "search": "Strecke suchen…", "noResult": "Keine Strecke gefunden.", "f.reset": "Zurücksetzen",
    "how.kicker": "Mitmachen", "how.title": "Vier Schritte, und du entscheidest",
    "how.0t": "Installiere die App", "how.0d": "LMU Stats Viewer, für Windows 10 und 11. Die App liest deine Ergebnisse direkt aus den Dateien des Spiels: nichts einzutippen.", "how.0cta": "App herunterladen",
    "how.1t": "Teilen aktivieren", "how.1d": "In der App unter Einstellungen → Community. Du siehst genau, was gesendet wird, bevor du bestätigst.",
    "how.2t": "Fahren", "how.2d": "Nach jeder Session wird deine beste gültige Runde automatisch gesendet. Nie die Runden anderer Fahrer.",
    "how.3t": "Vergleichen", "how.3d": "Deine Position auf jeder Kombo, in der App und hier, nach Klasse, Auto und Version.",
    "privacy": "Ohne deine Zustimmung wird nichts gesendet. Du erscheinst mit deinem LMU-Fahrernamen, deinem Land und deinem Steam-Avatar oder bleibst anonym, ganz wie du willst. Ein Klick in der App löscht alle deine Daten vom Server.",
    "empty.title": "Die Ranglisten öffnen", "empty.text": "Noch keine geteilten Runden. Installiere die App und aktiviere das Teilen, um zu den Ersten zu gehören.",
    "offline": "Der Dienst antwortet gerade nicht. Bitte versuche es in ein paar Minuten erneut.",
    "maint.title": "Aktualisierung läuft", "maint.text": "Die Website ist möglicherweise kurz nicht erreichbar. Aus der App geteilte Runden bleiben erhalten und werden automatisch erneut gesendet.", "footer.tagline": "Gemacht für die Le-Mans-Ultimate-Community.", 
    "footer.legal": "MIT-Lizenz · LMU Stats Viewer steht in keiner Verbindung zu Studio 397 oder Le Mans Ultimate. Die Referenzzeiten stammen von OhneSpeed und werden mit Quellenangabe gezeigt.",
    "crumbs": "Ranglisten", "provisional": "Vorläufige Wertung: {n} / 20 Fahrer. Die Werte stabilisieren sich mit weiteren geteilten Runden.",
    "kpi.drivers": "Fahrer", "kpi.best": "Beste Runde", "kpi.p10": "Top 10 %", "kpi.median": "Median", "kpi.laps": "Gültige Runden",
    "hist.title": "Wo die Fahrer stehen", "hist.sub": "Jeder Balken zählt die Fahrer, deren beste Runde in diesem 0,5-s-Bereich liegt. Links die Schnellsten, rechts die Langsamsten.", "hist.fast": "← schneller", "hist.slow": "langsamer →", "hist.axisY": "Fahrer", "hist.top10": "Top 10 %", "hist.median": "Median", "hist.p90": "90 %", "hist.bar": "{n} Fahrer zwischen {a} und {b}", "hist.you": "Du", "me.btn": "Meine Position", "me.title": "Deine Position", "me.noneFor": "{name}, du hast mit diesen Filtern keine Zeit in dieser Rangliste.", "me.notMe": "Das bin ich nicht", "me.noTimeHere": "Hier keine Zeit", "me.unknown": "Öffne diese Rangliste aus der App (Ranglisten → Auf der Website ansehen) oder klicke auf deinem Fahrerprofil auf „Das bin ich“.", "me.set": "Das bin ich", "me.pickPh": "Dein LMU-Fahrername…", "me.pickNone": "Kein Fahrer mit diesem Namen auf der Website (anonyme Fahrer sind nicht per Name auffindbar).", "me.saved": "Gespeichert: deine Zeile wird oben in den Ranglisten angeheftet.", "me.clear": "Vergessen", "me.jump": "Meine Position zeigen", "me.where": "Wo du stehst", "coffee": "Spendier mir einen Kaffee",
    "calc.title": "Wo liegt deine Zeit?", "calc.sub": "Gib eine Rundenzeit ein, um dich einzuordnen — die App macht das nach jeder Session automatisch.",
    "calc.first": "Bestzeit", "calc.last": "Letzter", "calc.nth": "{n}.", "calc.bottom": "Letzte {pct} %", "calc.top": "Top {pct} %", "calc.of": "von {n} Fahrern", "calc.rank": "Position", "calc.gapBest": "Abstand zur Bestzeit", "calc.gapMedian": "Abstand zum Median",
    "lg.title": "Was die Farben bedeuten", "lg.record": "Rekord der Rangliste", "lg.prov": "vorläufiger Rekord (weniger als 20 Fahrer)", "lg.best": "schnellster Sektor aller Fahrer", "lg.pop": "Beteiligung: Je länger der Balken, desto mehr Fahrer hat die Rangliste. Seine Farbe ist die der Klasse; ein voller Balken = die meistgefahrene Rangliste dieser Klasse.", "lg.pend": "Gelber Balken: vorläufige Rangliste, noch weniger als 20 Fahrer. Er füllt sich bis 20, dann wird die Rangliste endgültig.", "lb.title": "Rangliste", "lb.sub": "Beste Sektoren der Rangliste in Violett · Anonymität nach Wahl jedes Fahrers", "lb.more": "Mehr anzeigen",
    "col.driver": "Fahrer", "col.car": "Auto", "col.time": "Zeit", "col.gap": "Abstand", "col.version": "Version", "col.date": "Datum",
    "byCar.title": "Nach Auto", "byCar.sub": "Von der besten Runde (Balkenanfang) bis zum Median (Strich) jedes Modells",
    "versions.title": "Spielversionen", "versions.sub": "Jedes Update und seine BoP haben eine eigene Rangliste",
    "brakes.title": "Bremszonen der Community", "brakes.sub": "Wo {n} Fahrer auf ihrer schnellsten Runde bremsen.", "brakes.wait": "Noch nicht genug geteilte Runden", "brakes.waitD": "Bisher {n} von {min} Fahrern. Zum Mitmachen: App ab Version 1.2.1, Teilen aktiviert, dann eine saubere Runde im Trockenen.", "brakes.pick": "Wähle eine Klasse, um ihre Bremszonen zu sehen.", "brakes.corner": "Kurve", "brakes.speed": "Tempo", "brakes.dist": "Strecke", "brakes.spread": "Streuung", "brakes.spreadTip": "Abstand zwischen Fahrern, die früh, und solchen, die spät bremsen",
    "share.title": "Diese Seite teilen", "share.copy": "Link kopieren", "share.copied": "Link kopiert",
    "versions.all": "Alle", "find.ph": "Fahrer in dieser Rangliste finden…", "find.none": "Kein Fahrer mit diesem Namen auf dieser Kombo.", "find.matches": "Treffer: {n}", "search.ph": "Fahrer suchen…", "search.none": "Kein Fahrer gefunden", "search.combos": "{n} Kombos", "profile.kicker": "Fahrerprofil", "profile.sub": "Seine beste Runde und Position auf jeder Kombo (alle Versionen)", "profile.none": "Fahrer nicht gefunden (vielleicht anonym).", "profile.positions": "Platzierungen pro Kombination", "profile.k.combos": "Gefahrene Kombos", "profile.k.ranked": "Endgültig (20+ Fahrer)", "profile.k.records": "Rekorde", "profile.k.podiums": "Podien", "profile.k.best": "Beste Platzierung", "col.where": "Wo er steht", "col.gapFirst": "Abstand zu P1", "provisional.short": "vorläufig ({n}/20)", "col.track": "Strecke", "col.class": "Klasse", "col.rank": "Position", "col.top": "Top",
    "f.toggle": "Filter", "search.open": "Fahrer suchen", "f.circuit": "Strecke", "f.layout": "Variante", "f.class": "Klasse", "f.car": "Auto", "f.session": "Session", "f.mode": "Modus", "f.version": "Version", "f.all": "Alle", "f.allF": "Alle", "f.allClasses": "Alle Klassen", "trk.mod": "Inoffiziell", "trk.mods": "Inoffizielle Strecken", "trk.modTip": "Eine inoffizielle Strecke (Mod) ist eine von Spielern gebaute Strecke, die zusätzlich zu den Strecken des Spiels installiert wird.", "home.allClasses": "Rangliste der Strecke, alle Klassen", "f.race": "Rennen", "f.qualify": "Qualifying", "f.practice": "Training", "f.online": "Online", "f.offline": "Offline", "f.latest": "Neueste", "f.several": "Mehrere",
    "anon": "Fahrer {tag}", "notFound": "Auf dieser Kombo wurde noch keine Runde geteilt.", "back": "Zurück zu den Strecken", "latest": "aktuell",
    "f.search": "Suchen…", "inline.open": "Seite der Rangliste", "inline.more": "Alle {n} Fahrer ansehen", "col.detail": "Details", "col.compare": "Vergleich", "profile.open": "Profil öffnen (seine Kombinationen, mit deinen verglichen)", "profile.you": "Du", "profile.vsGap": "Dein Abstand", "profile.ahead": "Du liegst bei <b>{a} / {n}</b> gemeinsamen Kombinationen vorn.", "profile.noCommon": "Keine gemeinsame Kombination mit dir.", "profile.compare": "Vergleichen", "cmp.tip": "Mit diesem Fahrer vergleichen", "cmp.title": "Fahrervergleich", "cmp.close": "Schließen", "cmp.gap": "Abstand", "cmp.sectors": "Wo der Abstand entsteht", "cmp.detail": "Beste Runde", "cmp.behind": "{name} verliert <b>{gap} s</b> pro Runde, davon <b>{part} s in {sector}</b>.", "cmp.behindOnly": "{name} verliert <b>{gap} s</b> pro Runde.", "cmp.gains": "In {sector} ist es umgekehrt: <b>{gain} s</b> schneller.", "cmp.tie": "Gleiche Rundenzeit.", "cmp.optimal": "Ideale Runde (beste Sektoren)", "cmp.median": "Median-Tempo", "cmp.spread": "Konstanz (Median − Bestzeit)", "cmp.vmax": "Höchstgeschwindigkeit", "cmp.tyres": "Reifen", "cmp.session": "Session", "cmp.sessions": "Sessions auf dieser Kombination", "cmp.laps": "Gültige Runden auf dieser Kombination", "cmp.diffClass": "Unterschiedliche Klassen: Abstand nur als Richtwert.", "cmp.diffVersion": "Unterschiedliche Spielversionen ({a} / {b}): die Balance kann sich geändert haben.", "cmp.context": "Kontext", "cmp.with": "{name} vergleichen mit…", "cmp.other": "Ein anderer Fahrer", "cmp.change": "Anderen Fahrer wählen", "cmp.noTarget": "Dieser Fahrer hat mit diesen Filtern keine Zeit in dieser Rangliste.", "cmp.alone": "Einziger Fahrer in dieser Rangliste: niemand zum Vergleichen.", "cmp.you": "du",
    "nav.features": "Funktionen", "nav.community": "Ranglisten", "nav.setups": "Setups",
    "nav.liveries": "Lackierungen", "lv.title": "Offizielle Lackierungen", "lv.lead": "Unsere Autos für Le Mans Ultimate in den Farben der App, mit Derek und Nina, deinen Renningenieuren, an Bord.", "lv.free": "Frei nutzbar in deinen Rennen. Jedes Auto öffnet seine Seite auf RaceControl.", "lv.all": "Alle", "lv.open": "Auf RaceControl ansehen", "lv.count1": "1 Lackierung", "lv.count": "{n} Lackierungen", "lv.more": "Weitere Autos folgen: Die Lackierungen erscheinen nach und nach.",
    "nav.screenshots": "Screenshots", "nav.install": "Installation", "nav.faq": "FAQ", "nav.changelog": "Neuerungen", "nav.download": "Herunterladen", "footer.soloTip": "Ein Wort vom Entwickler", "footer.solo": "Ein Enthusiast, allein, abends nach Feierabend — und von Beruf kein Entwickler. Heißt: Es sind noch Bugs drin. Betrachte die App als in der Einrollrunde. Wenn dir einer begegnet, meld ihn — so verschwindet er am schnellsten.", "footer.noCookie": "Diese Website setzt keine Cookies und erhebt keine personenbezogenen Daten über ihre Besucher.", "footer.releases": "Versionen", "footer.issues": "Fehler melden",
  },
  it: {
    "meta.comboTitleAll": "Classifica LMU {course} — tutte le classi | LMU Stats Viewer", "meta.comboDescAll": "Migliori giri di Le Mans Ultimate a {course}, tutte le classi: classifica della community, distribuzione dei tempi e distacchi per auto.",
    "meta.lbTitle": "Classifiche LMU — migliori giri di Le Mans Ultimate per circuito e classe | LMU Stats Viewer", "meta.lbDesc": "Classifiche della community di Le Mans Ultimate (LMU): migliori tempi sul giro per circuito, classe (Hypercar, LMP2, LMP3, LMGT3), auto e versione del gioco. Tempi letti dai file del gioco.", "meta.comboTitle": "Classifica LMU {course} {class} — migliori giri | LMU Stats Viewer", "meta.comboDesc": "Migliori giri di Le Mans Ultimate a {course} in {class}: classifica della community, distribuzione dei tempi e distacchi per auto.", "meta.pilotTitle": "{name} — scheda pilota LMU | LMU Stats Viewer", "meta.pilotDesc": "Migliori giri e posizioni di {name} nelle classifiche della community di Le Mans Ultimate.",
    "su.title": "Setup della community", "su.lead": "I setup pubblicati dai piloti di LMU Stats Viewer, auto per auto, con il miglior giro fatto con ciascuno.", "su.privacy": "Un setup viene pubblicato solo quando il pilota lo fa nell'app (scheda del setup › Condividi). Le sue note personali e il percorso di installazione non vengono mai inviati.", "su.soonK": "Disponibile nella 1.2", "su.soonT": "Ancora nessun setup condiviso", "su.soonD": "La condivisione dei setup è arrivata con la 1.2. Attiva la classifica condivisa nell'app, apri un setup e clicca Condividi: il tuo sarà il primo di questa pagina.", "su.soon1": "Auto per auto, circuito per circuito, con il miglior giro fatto con ogni setup.", "su.soon2": "Installato nel posto giusto dal sito con un clic, con l'app.", "su.soon3": "Le tue note personali non partono mai: viene pubblicato solo il setup, e solo se lo decidi tu.", "su.soonDl": "Installa l'app", "su.soonDiscord": "Ricevi l'avviso su Discord", "su.tests": "Pubblicazioni di prova visibili (indirizzo con ?tests=1): gli altri visitatori non le vedono.", "su.f.car": "Auto", "su.f.track": "Circuito", "su.all": "Tutte", "su.allTracks": "Tutti", "su.by": "di", "su.versions": "{n} versioni", "su.dl1": "1 download", "su.dls": "{n} download", "su.openApp": "Apri nell'app", "su.noAppT": "Non si è aperto nulla?", "su.noAppD": "I setup della community si installano solo con LMU Stats Viewer 1.2 o successiva, su questo PC. Installa l'app (gratuita), poi clicca di nuovo sul pulsante.", "su.openAppTip": "LMU Stats Viewer 1.2 o successiva: il setup viene salvato nel posto giusto, con il nome che scegli.", "su.bestLap": "Miglior giro fatto con questo setup", "su.gameVer": "Versione del gioco", "su.col.setup": "Setup", "su.col.type": "Tipo", "su.col.dl": "Download", "su.count": "{n} setup", "su.count1": "1 setup", "su.emptyT": "Ancora nessun setup pubblicato", "su.emptyD": "I setup condivisi dall'app compariranno qui.", "su.hint": "I setup si scaricano con l'app LMU Stats Viewer (gratuita): il pulsante «Apri nell'app» salva il setup nel posto giusto, con il nome che scegli.",
    "home.title": "Classifiche della community", "home.lead": "I giri migliori dei piloti di LMU Stats Viewer, per circuito e per classe. Clicca su un tempo per aprire la classifica completa.", "home.trust": "Tempi letti dai file del gioco: nulla viene inserito a mano.",
    "su.colSetup": "Setup", "su.colLaps": "Guidato", "su.colAuthor": "Autore", "su.colDl": "Download",
    "su.laps": "{n} giri", "su.lap1": "1 giro", "su.wet": "pioggia {n}", "su.clean": "di cui {n} giri puliti", "su.lapsTip": "Giri guidati con questo setup dal suo autore, rilevati in pista dall'app",
    "home.me": "La mia scheda pilota", "home.board": "Tutte le classifiche", "home.count": "{n} classifiche", "home.count1": "1 classifica",
    "view.grid": "Per circuito", "view.list": "Elenco", "sort.popular": "Più frequentati", "sort.az": "A → Z",
    "mx.legend": "Partecipazione: numero di piloti, rispetto alla classifica più frequentata della stessa classe. Una classifica resta provvisoria finché conta meno di 20 piloti.", "col.recordCar": "Vettura", "col.recordDriver": "Detentore del record", "col.pop": "Partecipazione", "home.pending": "Provvisoria: {n} / 20 piloti", "home.open": "Classifica",
    "nav.share": "Condividi i miei giri",
    "stat.drivers": "Piloti", "stat.sessions": "Sessioni condivise", "stat.layouts": "Circuiti", "stat.layoutsSub": "{n} tracciati", "stat.ranked": "Classifiche",
    "stat.week": "+{n} questa settimana", "stat.rankedSub": "di cui {n} con 20+ piloti", "stat.live": "Aggiornato in tempo reale",
    "drivers": "piloti", "driver1": "pilota",
    "search": "Cerca un circuito…", "noResult": "Nessun circuito corrisponde.", "f.reset": "Cancella",
    "how.kicker": "Partecipa", "how.title": "Quattro passi, e decidi tu",
    "how.0t": "Installa l'app", "how.0d": "LMU Stats Viewer, per Windows 10 e 11. Legge i tuoi risultati direttamente dai file del gioco: niente da inserire.", "how.0cta": "Scarica l'app",
    "how.1t": "Attiva la condivisione", "how.1d": "Nell'app, Impostazioni → Community. Vedi esattamente cosa viene inviato prima di confermare.",
    "how.2t": "Guida", "how.2d": "Dopo ogni sessione, il tuo miglior giro valido viene inviato da solo. Mai quelli degli altri piloti.",
    "how.3t": "Confronta", "how.3d": "La tua posizione su ogni combo, nell'app e qui, per classe, vettura e versione.",
    "privacy": "Nulla viene inviato senza il tuo consenso. Appari con il tuo nome pilota di LMU, il tuo paese e il tuo avatar Steam, oppure resti anonimo, a tua scelta. Un clic nell'app cancella tutti i tuoi dati dal server.",
    "empty.title": "Le classifiche aprono", "empty.text": "Ancora nessun giro condiviso. Installa l'app e attiva la condivisione per essere tra i primi.",
    "offline": "Il servizio non risponde al momento. Riprova tra qualche minuto.",
    "maint.title": "Aggiornamento in corso", "maint.text": "Il sito potrebbe non essere disponibile per qualche istante. I giri condivisi dall'app vengono conservati e reinviati automaticamente.", "footer.tagline": "Fatto per la community di Le Mans Ultimate.", 
    "footer.legal": "Licenza MIT · LMU Stats Viewer non è affiliato a Studio 397 né a Le Mans Ultimate. I tempi di riferimento provengono da OhneSpeed e sono mostrati citandone la fonte.",
    "crumbs": "Classifiche", "provisional": "Classifica provvisoria: {n} / 20 piloti. I valori si stabilizzano con più giri condivisi.",
    "kpi.drivers": "Piloti", "kpi.best": "Miglior giro", "kpi.p10": "Top 10 %", "kpi.median": "Mediana", "kpi.laps": "Giri validi",
    "hist.title": "Dove si collocano i piloti", "hist.sub": "Ogni barra conta i piloti il cui miglior giro cade in quella fascia di 0,5 s. A sinistra i più veloci, a destra i più lenti.", "hist.fast": "← più veloce", "hist.slow": "più lento →", "hist.axisY": "piloti", "hist.top10": "Top 10 %", "hist.median": "Mediana", "hist.p90": "90 %", "hist.bar": "{n} pilota/i tra {a} e {b}", "hist.you": "Tu", "me.btn": "La mia posizione", "me.title": "La tua posizione", "me.noneFor": "{name}, non hai un tempo in questa classifica con questi filtri.", "me.notMe": "Non sono io", "me.noTimeHere": "Nessun tempo qui", "me.unknown": "Apri questa classifica dall'app (Classifiche → Vedi sul sito), oppure clicca «Sono io» sulla tua scheda pilota.", "me.set": "Sono io", "me.pickPh": "Il tuo nome pilota LMU…", "me.pickNone": "Nessun pilota con questo nome sul sito (un pilota anonimo non si può trovare per nome).", "me.saved": "Salvato: la tua riga sarà fissata in cima alle classifiche.", "me.clear": "Dimentica", "me.jump": "Mostra la mia posizione", "me.where": "Dove ti trovi", "coffee": "Offrimi un caffè",
    "calc.title": "Dove si colloca il tuo tempo?", "calc.sub": "Inserisci un tempo sul giro per collocarti — l'app lo fa da sola dopo ogni sessione.",
    "calc.first": "Miglior tempo", "calc.last": "Ultimo", "calc.nth": "{n}º", "calc.bottom": "Ultimi {pct} %", "calc.top": "Top {pct} %", "calc.of": "su {n} piloti", "calc.rank": "Posizione", "calc.gapBest": "Distacco dal migliore", "calc.gapMedian": "Distacco dalla mediana",
    "lg.title": "Cosa significano i colori", "lg.record": "record della classifica", "lg.prov": "record provvisorio (meno di 20 piloti)", "lg.best": "settore più veloce di tutti i piloti", "lg.pop": "Partecipazione: più la barra è lunga, più piloti ha la classifica. Il suo colore è quello della classe; una barra piena = la classifica più frequentata di quella classe.", "lg.pend": "Barra gialla: classifica provvisoria, ancora meno di 20 piloti. Si riempie fino a 20, poi la classifica diventa definitiva.", "lb.title": "Classifica", "lb.sub": "Migliori settori della classifica in viola · anonimato a scelta di ogni pilota", "lb.more": "Mostra altri",
    "col.driver": "Pilota", "col.car": "Vettura", "col.time": "Tempo", "col.gap": "Distacco", "col.version": "Versione", "col.date": "Data",
    "byCar.title": "Per vettura", "byCar.sub": "Dal miglior giro (inizio della barra) alla mediana (tacca) di ogni modello",
    "versions.title": "Versioni del gioco", "versions.sub": "Ogni aggiornamento e il suo BoP hanno una classifica propria",
    "brakes.title": "Zone di frenata della community", "brakes.sub": "Dove frenano {n} piloti, nel loro giro più veloce.", "brakes.wait": "Non ci sono ancora abbastanza giri condivisi", "brakes.waitD": "{n} di {min} piloti per ora. Per partecipare: app versione 1.2.1 o successiva, condivisione attiva, poi un giro pulito sull'asciutto.", "brakes.pick": "Scegli una classe per vedere le sue frenate.", "brakes.corner": "Curva", "brakes.speed": "Velocità", "brakes.dist": "Distanza", "brakes.spread": "Scarto", "brakes.spreadTip": "Differenza tra chi frena presto e chi frena tardi",
    "share.title": "Condividi questa pagina", "share.copy": "Copia il link", "share.copied": "Link copiato",
    "versions.all": "Tutte", "find.ph": "Trova un pilota in questa classifica…", "find.none": "Nessun pilota con questo nome su questa combo.", "find.matches": "Risultati: {n}", "search.ph": "Cerca un pilota…", "search.none": "Nessun pilota trovato", "search.combos": "{n} combo", "profile.kicker": "Scheda pilota", "profile.sub": "Il suo miglior giro e la sua posizione su ogni combo (tutte le versioni)", "profile.none": "Pilota non trovato (forse è anonimo).", "profile.positions": "Le sue posizioni per combo", "profile.k.combos": "Combo guidate", "profile.k.ranked": "Definitive (20+ piloti)", "profile.k.records": "Record", "profile.k.podiums": "Podi", "profile.k.best": "Miglior piazzamento", "col.where": "Dove si colloca", "col.gapFirst": "Distacco dal 1º", "provisional.short": "provvisoria ({n}/20)", "col.track": "Circuito", "col.class": "Classe", "col.rank": "Posizione", "col.top": "Top",
    "f.toggle": "Filtri", "search.open": "Cerca un pilota", "f.circuit": "Circuito", "f.layout": "Tracciato", "f.class": "Classe", "f.car": "Vettura", "f.session": "Sessione", "f.mode": "Modo", "f.version": "Versione", "f.all": "Tutti", "f.allF": "Tutte", "f.allClasses": "Tutte le classi", "trk.mod": "Non ufficiale", "trk.mods": "Circuiti non ufficiali", "trk.modTip": "Un circuito non ufficiale (mod) è un circuito creato dai giocatori, da installare in aggiunta a quelli del gioco.", "home.allClasses": "Classifica del circuito, tutte le classi", "f.race": "Gara", "f.qualify": "Qualifica", "f.practice": "Prove libere", "f.online": "Online", "f.offline": "Offline", "f.latest": "Ultima", "f.several": "Diverse",
    "anon": "Pilota {tag}", "notFound": "Nessuno ha ancora condiviso un giro su questa combo.", "back": "Torna ai circuiti", "latest": "attuale",
    "f.search": "Cerca…", "inline.open": "Pagina della classifica", "inline.more": "Vedi tutti i {n} piloti", "col.detail": "Dettagli", "col.compare": "Confronta", "profile.open": "Apri la sua scheda (le sue combo, confrontate con le tue)", "profile.you": "Tu", "profile.vsGap": "Il tuo distacco", "profile.ahead": "Sei davanti su <b>{a} / {n}</b> combo in comune.", "profile.noCommon": "Nessuna combo in comune con te.", "profile.compare": "Confronta", "cmp.tip": "Confronta con questo pilota", "cmp.title": "Confronto piloti", "cmp.close": "Chiudi", "cmp.gap": "Distacco", "cmp.sectors": "Dove nasce il distacco", "cmp.detail": "Miglior giro", "cmp.behind": "{name} perde <b>{gap} s</b> al giro, di cui <b>{part} s in {sector}</b>.", "cmp.behindOnly": "{name} perde <b>{gap} s</b> al giro.", "cmp.gains": "In {sector} è il contrario: <b>{gain} s</b> più veloce.", "cmp.tie": "Stesso tempo sul giro.", "cmp.optimal": "Giro ideale (migliori settori)", "cmp.median": "Passo mediano", "cmp.spread": "Costanza (mediano − migliore)", "cmp.vmax": "Velocità massima", "cmp.tyres": "Gomme", "cmp.session": "Sessione", "cmp.sessions": "Sessioni su questa combo", "cmp.laps": "Giri validi su questa combo", "cmp.diffClass": "Classi diverse: il distacco è solo indicativo.", "cmp.diffVersion": "Versioni del gioco diverse ({a} / {b}): il bilanciamento può essere cambiato.", "cmp.context": "Contesto", "cmp.with": "Confronta {name} con…", "cmp.other": "Un altro pilota", "cmp.change": "Scegli un altro pilota", "cmp.noTarget": "Questo pilota non ha un tempo in questa classifica con questi filtri.", "cmp.alone": "Unico pilota in questa classifica: nessuno con cui confrontarsi.", "cmp.you": "tu",
    "nav.features": "Funzionalità", "nav.community": "Classifiche", "nav.setups": "Setup",
    "nav.liveries": "Livree", "lv.title": "Livree ufficiali", "lv.lead": "Le nostre auto per Le Mans Ultimate con i colori dell'app, con Derek e Nina, i tuoi ingegneri di pista, a bordo.", "lv.free": "Libere da usare nelle tue gare. Ogni auto apre la sua scheda su RaceControl.", "lv.all": "Tutte", "lv.open": "Vedi su RaceControl", "lv.count1": "1 livrea", "lv.count": "{n} livree", "lv.more": "Altre auto in arrivo: le livree vengono pubblicate man mano.",
    "nav.screenshots": "Screenshot", "nav.install": "Installazione", "nav.faq": "FAQ", "nav.changelog": "Novità", "nav.download": "Scarica", "footer.soloTip": "Una parola dallo sviluppatore", "footer.solo": "Un appassionato, da solo, la sera dopo il lavoro — e non sviluppatore di professione. Vale a dire che qualche bug c'è ancora: considera l'app nel suo giro di rodaggio. Se ne incontri uno, segnalalo: è il modo più sicuro per vederlo sparire.", "footer.noCookie": "Questo sito non usa cookie e non raccoglie dati personali sui suoi visitatori.", "footer.releases": "Versioni", "footer.issues": "Segnala un bug",
  },
  pt: {
    "meta.comboTitleAll": "Classificação LMU {course} — todas as classes | LMU Stats Viewer", "meta.comboDescAll": "Melhores voltas de Le Mans Ultimate em {course}, todas as classes: classificação da comunidade, distribuição dos tempos de volta e diferenças por carro.",
    "meta.lbTitle": "Classificações LMU — tempos de volta de Le Mans Ultimate por pista e classe | LMU Stats Viewer", "meta.lbDesc": "Classificações da comunidade de Le Mans Ultimate (LMU): melhores tempos de volta por pista, classe (Hypercar, LMP2, LMP3, LMGT3), carro e versão do jogo. Tempos lidos dos próprios arquivos do jogo.", "meta.comboTitle": "Classificação LMU {course} {class} — melhores voltas | LMU Stats Viewer", "meta.comboDesc": "Melhores voltas de Le Mans Ultimate em {course} na {class}: classificação da comunidade, distribuição dos tempos de volta e diferenças por carro.", "meta.pilotTitle": "{name} — perfil de piloto LMU | LMU Stats Viewer", "meta.pilotDesc": "Melhores voltas e posições de {name} nas classificações da comunidade de Le Mans Ultimate.",
    "su.title": "Setups da comunidade", "su.lead": "Setups publicados pelos pilotos do LMU Stats Viewer, carro por carro, com a melhor volta que fizeram com eles.", "su.privacy": "Um setup só é publicado quando o próprio piloto faz isso no app (ficha do setup › Compartilhar). Suas anotações pessoais e o caminho de instalação nunca são enviados.", "su.soonK": "Disponível na 1.2", "su.soonT": "Nenhum setup compartilhado ainda", "su.soonD": "O compartilhamento de setups chegou com a 1.2. Ative o ranking compartilhado no app, abra um setup e clique em Compartilhar: o seu será o primeiro desta página.", "su.soon1": "Carro por carro, pista por pista, com a melhor volta feita com cada setup.", "su.soon2": "Instalado no lugar certo pelo site com um clique, com o app.", "su.soon3": "Suas anotações pessoais nunca são enviadas: só o setup é publicado, e só se você quiser.", "su.soonDl": "Instalar o app", "su.soonDiscord": "Ser avisado no Discord", "su.tests": "Publicações de teste exibidas (endereço com ?tests=1): os outros visitantes não as veem.", "su.f.car": "Carro", "su.f.track": "Pista", "su.all": "Todos", "su.allTracks": "Todas", "su.by": "por", "su.versions": "{n} versões", "su.dl1": "1 download", "su.dls": "{n} downloads", "su.openApp": "Abrir no app", "su.noAppT": "Nada abriu?", "su.noAppD": "Os setups da comunidade só são instalados com o LMU Stats Viewer 1.2 ou mais recente, neste PC. Instale o app (gratuito) e clique de novo no botão.", "su.openAppTip": "LMU Stats Viewer 1.2 ou mais recente: o setup é salvo no lugar certo, com o nome que você escolher.", "su.bestLap": "Melhor volta feita com este setup", "su.gameVer": "Versão do jogo", "su.col.setup": "Setup", "su.col.type": "Tipo", "su.col.dl": "Downloads", "su.count": "{n} setups", "su.count1": "1 setup", "su.emptyT": "Nenhum setup publicado ainda", "su.emptyD": "Os setups compartilhados pelo app aparecerão aqui.", "su.hint": "Os setups são baixados com o app LMU Stats Viewer (gratuito): o botão “Abrir no app” salva o setup no lugar certo, com o nome que você escolher.",
    "home.title": "Classificações da comunidade", "home.lead": "As melhores voltas dos pilotos do LMU Stats Viewer, por pista e por classe. Clique em um tempo de volta para abrir a classificação completa.", "home.trust": "Tempos lidos dos próprios arquivos do jogo: nada é digitado à mão.",
    "su.colSetup": "Setup", "su.colLaps": "Rodado", "su.colAuthor": "Autor", "su.colDl": "Downl.",
    "su.laps": "{n} voltas", "su.lap1": "1 volta", "su.wet": "chuva {n}", "su.clean": "sendo {n} voltas limpas", "su.lapsTip": "Voltas feitas com este setup pelo autor, detectadas na pista pelo app",
    "home.me": "Meu perfil de piloto", "home.board": "Todas as classificações", "home.count": "{n} classificações", "home.count1": "1 classificação",
    "view.grid": "Por pista", "view.list": "Lista", "sort.popular": "Mais rodados", "sort.az": "A → Z",
    "mx.legend": "Popularidade: número de pilotos, comparado com a classificação mais rodada da mesma classe. Uma classificação é provisória enquanto tiver menos de 20 pilotos.", "col.recordCar": "Carro", "col.recordDriver": "Dono do recorde", "col.pop": "Popularidade", "home.pending": "Provisória: {n} / 20 pilotos", "home.open": "Classificação",
    "nav.share": "Compartilhar minhas voltas",
    "stat.drivers": "Pilotos", "stat.sessions": "Sessões compartilhadas", "stat.layouts": "Pistas", "stat.layoutsSub": "{n} traçados", "stat.ranked": "Classificações",
    "stat.week": "+{n} esta semana", "stat.rankedSub": "{n} com 20+ pilotos", "stat.live": "Atualizado ao vivo",
    "drivers": "pilotos", "driver1": "piloto",
    "search": "Buscar uma pista…", "noResult": "Nenhuma pista corresponde.", "f.reset": "Limpar",
    "how.kicker": "Contribuir", "how.title": "Quatro passos, e você continua no controle",
    "how.0t": "Instale o app", "how.0d": "LMU Stats Viewer, para Windows 10 e 11. Ele lê seus resultados direto dos arquivos do jogo: nada para digitar.", "how.0cta": "Baixar o app",
    "how.1t": "Ative o compartilhamento", "how.1d": "No app, Configurações → Comunidade. Você vê exatamente o que é enviado antes de confirmar.",
    "how.2t": "Pilote", "how.2d": "Depois de cada sessão, sua melhor volta válida é enviada automaticamente. Nunca as voltas dos outros pilotos.",
    "how.3t": "Compare", "how.3d": "Sua posição em cada combo, no app e aqui, por classe, carro e versão.",
    "privacy": "Nada é enviado sem o seu consentimento. Você aparece com seu nome de piloto do LMU, seu país e seu avatar da Steam, ou fica anônimo, você escolhe. Um clique no app apaga todos os seus dados do servidor.",
    "empty.title": "As classificações estão abrindo", "empty.text": "Nenhuma volta compartilhada ainda. Instale o app e ative o compartilhamento para estar entre os primeiros.",
    "offline": "O serviço não está respondendo no momento. Tente novamente em alguns minutos.",
    "maint.title": "Atualização em andamento", "maint.text": "O site pode ficar indisponível por alguns instantes. As voltas compartilhadas pelo app são guardadas e reenviadas automaticamente.", "footer.tagline": "Feito para a comunidade de Le Mans Ultimate.",
    "footer.legal": "Licença MIT · O LMU Stats Viewer não é afiliado à Studio 397 nem a Le Mans Ultimate. Os tempos de referência vêm do OhneSpeed e são exibidos com crédito.",
    "crumbs": "Classificações", "provisional": "Classificação provisória: {n} / 20 pilotos. Os números se estabilizam conforme mais voltas são compartilhadas.",
    "kpi.drivers": "Pilotos", "kpi.best": "Melhor volta", "kpi.p10": "Top 10%", "kpi.median": "Mediana", "kpi.laps": "Voltas válidas",
    "hist.title": "Onde os pilotos estão", "hist.sub": "Cada barra conta os pilotos cuja melhor volta cai nessa faixa de 0,5 s. Os mais rápidos à esquerda, os mais lentos à direita.", "hist.fast": "← mais rápido", "hist.slow": "mais lento →", "hist.axisY": "pilotos", "hist.top10": "Top 10%", "hist.median": "Mediana", "hist.p90": "90%", "hist.bar": "{n} piloto(s) entre {a} e {b}", "hist.you": "Você", "me.btn": "Minha posição", "me.title": "Sua posição", "me.noneFor": "{name}, você não tem tempo nesta classificação com estes filtros.", "me.notMe": "Não sou eu", "me.noTimeHere": "Sem tempo aqui", "me.unknown": "Abra esta classificação pelo app (Classificações → Ver no site) ou clique em “Sou eu” no seu perfil de piloto.", "me.set": "Sou eu", "me.pickPh": "Seu nome de piloto do LMU…", "me.pickNone": "Nenhum piloto com esse nome no site (pilotos anônimos não podem ser encontrados pelo nome).", "me.saved": "Salvo: sua linha ficará fixada no topo das classificações.", "me.clear": "Esquecer", "me.jump": "Ver minha posição", "me.where": "Onde você está", "coffee": "Me pague um café",
    "calc.title": "Onde fica o seu tempo?", "calc.sub": "Digite um tempo de volta para se posicionar — o app faz isso sozinho depois de cada sessão.",
    "calc.first": "Melhor tempo", "calc.last": "Último", "calc.nth": "{n}º", "calc.bottom": "Últimos {pct}%", "calc.top": "Top {pct}%", "calc.of": "de {n} pilotos", "calc.rank": "Posição", "calc.gapBest": "Diferença para o melhor", "calc.gapMedian": "Diferença para a mediana",
    "lg.title": "O que as cores significam", "lg.record": "recorde da classificação", "lg.prov": "recorde provisório (menos de 20 pilotos)", "lg.best": "setor mais rápido de todos os pilotos", "lg.pop": "Popularidade: quanto mais longa a barra, mais pilotos a classificação tem. A cor é a da classe; barra cheia = a classificação mais popular dessa classe.", "lg.pend": "Barra amarela: classificação provisória, ainda com menos de 20 pilotos. Ela se enche até 20, e então a classificação passa a ser definitiva.", "lb.title": "Classificação", "lb.sub": "Melhores setores da classificação em roxo · o anonimato é escolha de cada piloto", "lb.more": "Mostrar mais",
    "col.driver": "Piloto", "col.car": "Carro", "col.time": "Tempo", "col.gap": "Diferença", "col.version": "Versão", "col.date": "Data",
    "byCar.title": "Por carro", "byCar.sub": "Da melhor volta (início da barra) à mediana (traço) de cada modelo",
    "versions.title": "Versões do jogo", "versions.sub": "Cada atualização e seu BoP têm a própria classificação",
    "brakes.title": "Zonas de frenagem da comunidade", "brakes.sub": "Onde {n} pilotos freiam, na volta mais rápida de cada um.", "brakes.wait": "Ainda não há voltas compartilhadas suficientes", "brakes.waitD": "{n} de {min} pilotos por enquanto. Para participar: app na versão 1.2.1 ou mais recente, compartilhamento ativado e uma volta limpa no seco.", "brakes.pick": "Escolha uma classe para ver as frenagens.", "brakes.corner": "Curva", "brakes.speed": "Velocidade", "brakes.dist": "Distância", "brakes.spread": "Variação", "brakes.spreadTip": "Diferença entre quem freia cedo e quem freia tarde",
    "share.title": "Compartilhar esta página", "share.copy": "Copiar link", "share.copied": "Link copiado",
    "versions.all": "Todas", "find.ph": "Encontrar um piloto nesta classificação…", "find.none": "Nenhum piloto com esse nome neste combo.", "find.matches": "Resultados: {n}", "search.ph": "Buscar um piloto…", "search.none": "Nenhum piloto encontrado", "search.combos": "{n} combos", "profile.kicker": "Perfil de piloto", "profile.sub": "A melhor volta e a posição em cada combo (todas as versões)", "profile.none": "Piloto não encontrado (talvez seja anônimo).", "profile.positions": "Posições por combo", "profile.k.combos": "Combos rodados", "profile.k.ranked": "Definitivas (20+ pilotos)", "profile.k.records": "Recordes", "profile.k.podiums": "Pódios", "profile.k.best": "Melhor posição", "col.where": "Onde está", "col.gapFirst": "Diferença para o P1", "provisional.short": "provisória ({n}/20)", "col.track": "Pista", "col.class": "Classe", "col.rank": "Posição", "col.top": "Top",
    "f.toggle": "Filtros", "search.open": "Buscar um piloto", "f.circuit": "Pista", "f.layout": "Traçado", "f.class": "Classe", "f.car": "Carro", "f.session": "Sessão", "f.mode": "Modo", "f.version": "Versão", "f.all": "Todos", "f.allF": "Todas", "f.allClasses": "Todas as classes", "trk.mod": "Não oficial", "trk.mods": "Circuitos não oficiais", "trk.modTip": "Um circuito não oficial (mod) é um circuito feito por jogadores, instalado além dos circuitos do jogo.", "home.allClasses": "Classificação da pista, todas as classes", "f.race": "Corrida", "f.qualify": "Classificatório", "f.practice": "Treino", "f.online": "Online", "f.offline": "Offline", "f.latest": "Mais recente", "f.several": "Várias",
    "anon": "Piloto {tag}", "notFound": "Ninguém compartilhou uma volta neste combo ainda.", "back": "Voltar às pistas", "latest": "atual",
    "f.search": "Buscar…", "inline.open": "Página da classificação", "inline.more": "Ver os {n} pilotos", "col.detail": "Detalhes", "col.compare": "Comparar", "profile.open": "Abrir o perfil (os combos dele, comparados com os seus)", "profile.you": "Você", "profile.vsGap": "Sua diferença", "profile.ahead": "Você está à frente em <b>{a} / {n}</b> combos em comum.", "profile.noCommon": "Nenhum combo em comum com você.", "profile.compare": "Comparar", "cmp.tip": "Comparar com este piloto", "cmp.title": "Comparação de pilotos", "cmp.close": "Fechar", "cmp.gap": "Diferença", "cmp.sectors": "Onde a diferença aparece", "cmp.detail": "Melhor volta", "cmp.behind": "{name} perde <b>{gap} s</b> por volta, sendo <b>{part} s no {sector}</b>.", "cmp.behindOnly": "{name} perde <b>{gap} s</b> por volta.", "cmp.gains": "No {sector} é o contrário: <b>{gain} s</b> mais rápido.", "cmp.tie": "Mesmo tempo de volta.", "cmp.optimal": "Volta ideal (melhores setores)", "cmp.median": "Ritmo mediano", "cmp.spread": "Consistência (mediana − melhor)", "cmp.vmax": "Velocidade máxima", "cmp.tyres": "Pneus", "cmp.session": "Sessão", "cmp.sessions": "Sessões neste combo", "cmp.laps": "Voltas válidas neste combo", "cmp.diffClass": "Classes diferentes: a diferença é apenas indicativa.", "cmp.diffVersion": "Versões do jogo diferentes ({a} / {b}): o balanceamento pode ter mudado.", "cmp.context": "Contexto", "cmp.with": "Comparar {name} com…", "cmp.other": "Outro piloto", "cmp.change": "Escolher outro piloto", "cmp.noTarget": "Este piloto não tem tempo nesta classificação com estes filtros.", "cmp.alone": "Único piloto nesta classificação: ninguém para comparar.", "cmp.you": "você",
    "nav.features": "Recursos", "nav.community": "Classificações", "nav.setups": "Setups",
    "nav.liveries": "Pinturas", "lv.title": "Pinturas oficiais", "lv.lead": "Nossos carros do Le Mans Ultimate nas cores do app, com Derek e Nina, seus engenheiros de corrida, a bordo.", "lv.free": "Livres para usar nas suas corridas. Cada carro abre sua página no RaceControl.", "lv.all": "Todas", "lv.open": "Ver no RaceControl", "lv.count1": "1 pintura", "lv.count": "{n} pinturas", "lv.more": "Mais carros a caminho: as pinturas são publicadas aos poucos.",
    "nav.screenshots": "Capturas de tela", "nav.install": "Instalação", "nav.faq": "FAQ", "nav.changelog": "Novidades", "nav.download": "Baixar", "footer.soloTip": "Uma palavra do desenvolvedor", "footer.solo": "Um entusiasta, sozinho, à noite depois do trabalho — e não desenvolvedor de profissão. Ou seja, ainda há bugs: considere o app em volta de amaciamento. Encontrou um? Reporte, é o jeito mais seguro de vê-lo sumir.", "footer.noCookie": "Este site não usa cookies e não coleta nenhum dado pessoal dos seus visitantes.", "footer.releases": "Versões", "footer.issues": "Reportar um bug",
  },
  pl: {
    "meta.comboTitleAll": "Ranking LMU {course} — wszystkie klasy | LMU Stats Viewer",
    "meta.comboDescAll": "Najlepsze czasy okrążeń w Le Mans Ultimate na torze {course}, wszystkie klasy: ranking społeczności, rozkład czasów okrążeń i straty według aut.",
    "meta.lbTitle": "Rankingi LMU — czasy okrążeń w Le Mans Ultimate według toru i klasy | LMU Stats Viewer",
    "meta.lbDesc": "Rankingi społeczności Le Mans Ultimate (LMU): najlepsze czasy okrążeń według toru, klasy (Hypercar, LMP2, LMP3, LMGT3), auta i wersji gry. Czasy odczytywane z plików samej gry.",
    "meta.comboTitle": "Ranking LMU {course} {class} — najlepsze czasy okrążeń | LMU Stats Viewer",
    "meta.comboDesc": "Najlepsze czasy okrążeń w Le Mans Ultimate na torze {course} w klasie {class}: ranking społeczności, rozkład czasów okrążeń i straty według aut.",
    "meta.pilotTitle": "{name} — profil kierowcy LMU | LMU Stats Viewer",
    "meta.pilotDesc": "Najlepsze okrążenia i pozycje kierowcy {name} w rankingach społeczności Le Mans Ultimate.",
    "su.title": "Setupy społeczności",
    "su.lead": "Setupy opublikowane przez kierowców LMU Stats Viewer, auto po aucie, z najlepszym okrążeniem, jakie na nich przejechali.",
    "su.privacy": "Setup jest publikowany tylko wtedy, gdy kierowca zrobi to w aplikacji (setup sheet › Share). Jego prywatne notatki i ścieżka instalacji nigdy nie są wysyłane.",
    "su.soonK": "Dostępne od 1.2",
    "su.soonT": "Nikt jeszcze nie udostępnił setupu",
    "su.soonD": "Udostępnianie setupów pojawiło się w wersji 1.2. Włącz w aplikacji udostępnianie rankingów, otwórz setup i kliknij Udostępnij: twój będzie pierwszy na tej stronie.",
    "su.soon1": "Auto po aucie, tor po torze, z najlepszym okrążeniem przejechanym na każdym setupie.",
    "su.soon2": "Instalacja ze strony we właściwym miejscu, jednym kliknięciem, przez aplikację.",
    "su.soon3": "Twoje prywatne notatki nigdzie nie trafiają: publikowany jest tylko setup i tylko wtedy, gdy tego chcesz.",
    "su.soonDl": "Zainstaluj aplikację",
    "su.soonDiscord": "Powiadomienie na Discordzie",
    "su.tests": "Widoczne publikacje testowe (adres z ?tests=1): inni odwiedzający ich nie widzą.",
    "su.f.car": "Auto",
    "su.f.track": "Tor",
    "su.all": "Wszystkie",
    "su.allTracks": "Wszystkie",
    "su.by": "autor:",
    "su.versions": "Wersje: {n}",
    "su.dl1": "1 pobranie",
    "su.dls": "Pobrania: {n}",
    "su.openApp": "Otwórz w aplikacji",
    "su.noAppT": "Nic się nie otworzyło?",
    "su.noAppD": "Setupy społeczności można zainstalować tylko z LMU Stats Viewer 1.2 lub nowszym, na tym komputerze. Zainstaluj aplikację (za darmo), a potem kliknij przycisk ponownie.",
    "su.openAppTip": "LMU Stats Viewer 1.2 lub nowszy: setup zapisuje się we właściwym miejscu, pod wybraną przez ciebie nazwą.",
    "su.bestLap": "Najlepsze okrążenie na tym setupie",
    "su.gameVer": "Wersja gry",
    "su.col.setup": "Setup",
    "su.col.type": "Typ",
    "su.col.dl": "Pobrania",
    "su.count": "Setupy: {n}",
    "su.count1": "1 setup",
    "su.emptyT": "Nie opublikowano jeszcze żadnego setupu",
    "su.emptyD": "Tutaj pojawią się setupy udostępnione z aplikacji.",
    "su.hint": "Setupy pobierasz przez aplikację LMU Stats Viewer (darmową): przycisk „Otwórz w aplikacji” zapisuje setup we właściwym miejscu, pod wybraną przez ciebie nazwą.",
    "home.title": "Rankingi społeczności",
    "home.lead": "Najlepsze okrążenia kierowców LMU Stats Viewer według toru i klasy. Kliknij czas, aby otworzyć pełny ranking.",
    "home.trust": "Czasy odczytywane z plików samej gry: nic nie jest wpisywane ręcznie.",
    "su.colSetup": "Setup",
    "su.colLaps": "Przebieg",
    "su.colAuthor": "Autor",
    "su.colDl": "Pobr.",
    "su.laps": "{n} okr.",
    "su.lap1": "1 okr.",
    "su.wet": "na mokrym {n}",
    "su.clean": "w tym czyste okrążenia: {n}",
    "su.lapsTip": "Okrążenia przejechane na tym setupie przez autora, rozpoznane na torze przez aplikację",
    "home.me": "Mój profil kierowcy",
    "home.board": "Wszystkie rankingi",
    "home.count": "Rankingi: {n}",
    "home.count1": "1 ranking",
    "view.grid": "Według torów",
    "view.list": "Lista",
    "sort.popular": "Najpopularniejsze",
    "sort.az": "A → Z",
    "mx.legend": "Popularność: liczba kierowców w porównaniu z najpopularniejszym rankingiem tej samej klasy. Ranking pozostaje tymczasowy, dopóki nie ma w nim 20 kierowców.",
    "col.recordCar": "Auto",
    "col.recordDriver": "Rekordzista",
    "col.pop": "Popularność",
    "home.pending": "Tymczasowy: {n} / 20 kierowców",
    "home.open": "Ranking",
    "nav.share": "Udostępnij okrążenia",
    "stat.drivers": "Kierowcy",
    "stat.sessions": "Udostępnione sesje",
    "stat.layouts": "Tory",
    "stat.layoutsSub": "układy: {n}",
    "stat.ranked": "Rankingi",
    "stat.week": "+{n} w tym tygodniu",
    "stat.rankedSub": "z 20+ kierowcami: {n}",
    "stat.live": "Aktualizowane na żywo",
    "drivers": "kier.",
    "driver1": "kierowca",
    "search": "Szukaj toru…",
    "noResult": "Nie znaleziono takiego toru.",
    "f.reset": "Wyczyść",
    "how.kicker": "Dołącz",
    "how.title": "Cztery kroki, a kontrola zostaje po twojej stronie",
    "how.0t": "Zainstaluj aplikację",
    "how.0d": "LMU Stats Viewer dla Windows 10 i 11. Odczytuje twoje wyniki prosto z plików gry: niczego nie trzeba wpisywać.",
    "how.0cta": "Pobierz aplikację",
    "how.1t": "Włącz udostępnianie",
    "how.1d": "W aplikacji: Settings → Community. Zanim potwierdzisz, widzisz dokładnie, co zostanie wysłane.",
    "how.2t": "Jedź",
    "how.2d": "Po każdej sesji twoje najlepsze ważne okrążenie jest wysyłane automatycznie. Nigdy okrążenia innych kierowców.",
    "how.3t": "Porównuj",
    "how.3d": "Twoja pozycja w każdej kombinacji, w aplikacji i tutaj, według klasy, auta i wersji.",
    "privacy": "Nic nie jest wysyłane bez twojej zgody. Widnieje twoja nazwa kierowcy z LMU, z krajem i awatarem Steam, albo zachowujesz anonimowość — wybór należy do ciebie. Jedno kliknięcie w aplikacji usuwa wszystkie twoje dane z serwera.",
    "empty.title": "Rankingi właśnie startują",
    "empty.text": "Nikt jeszcze nie udostępnił okrążeń. Zainstaluj aplikację i włącz udostępnianie, aby znaleźć się wśród pierwszych.",
    "offline": "Usługa chwilowo nie odpowiada. Spróbuj ponownie za kilka minut.",
    "maint.title": "Trwa aktualizacja",
    "maint.text": "Strona może być przez chwilę niedostępna. Okrążenia udostępnione z aplikacji są zachowane i zostaną automatycznie wysłane ponownie.",
    "footer.tagline": "Stworzone dla społeczności Le Mans Ultimate.",
    "footer.legal": "Licencja MIT · LMU Stats Viewer nie jest powiązany ze Studio 397 ani z Le Mans Ultimate. Czasy referencyjne pochodzą od OhneSpeed i są pokazywane z podaniem źródła.",
    "crumbs": "Rankingi",
    "provisional": "Ranking tymczasowy: {n} / 20 kierowców. Liczby ustabilizują się, gdy przybędzie udostępnionych okrążeń.",
    "kpi.drivers": "Kierowcy",
    "kpi.best": "Najlepsze okrążenie",
    "kpi.p10": "Top 10%",
    "kpi.median": "Mediana",
    "kpi.laps": "Ważne okrążenia",
    "hist.title": "Jak rozkładają się kierowcy",
    "hist.sub": "Każdy słupek to liczba kierowców, których najlepsze okrążenie mieści się w danym przedziale 0,5 s. Najszybsi po lewej, najwolniejsi po prawej.",
    "hist.fast": "← szybciej",
    "hist.slow": "wolniej →",
    "hist.axisY": "kierowcy",
    "hist.top10": "Top 10%",
    "hist.median": "Mediana",
    "hist.p90": "90%",
    "hist.bar": "Kierowcy między {a} a {b}: {n}",
    "hist.you": "Ty",
    "me.btn": "Moja pozycja",
    "me.title": "Twoja pozycja",
    "me.noneFor": "{name}, nie masz czasu w tym rankingu przy tych filtrach.", "me.notMe": "To nie ja", "me.noTimeHere": "Brak czasu tutaj",
    "me.unknown": "Otwórz ten ranking z aplikacji (Leaderboards → View on the site) albo kliknij „To ja” w swoim profilu kierowcy.",
    "me.set": "To ja",
    "me.pickPh": "Twoja nazwa kierowcy w LMU…",
    "me.pickNone": "Na stronie nie ma kierowcy o tej nazwie (anonimowych kierowców nie da się znaleźć po nazwie).",
    "me.saved": "Zapisano: twój wiersz będzie przypięty na górze rankingów.",
    "me.clear": "Zapomnij",
    "me.jump": "Pokaż moją pozycję",
    "me.where": "Gdzie jesteś",
    "coffee": "Postaw mi kawę",
    "calc.title": "Jak wypada twój czas?",
    "calc.sub": "Wpisz czas okrążenia, aby sprawdzić swoje miejsce — aplikacja robi to automatycznie po każdej sesji.",
    "calc.first": "Najlepszy czas",
    "calc.last": "Ostatnie miejsce",
    "calc.nth": "{n}.",
    "calc.bottom": "Ostatnie {pct}%",
    "calc.top": "Top {pct}%",
    "calc.of": "z {n} kierowców",
    "calc.rank": "Pozycja",
    "calc.gapBest": "Strata do najlepszego",
    "calc.gapMedian": "Różnica do mediany",
    "lg.title": "Co oznaczają kolory",
    "lg.record": "rekord rankingu",
    "lg.prov": "rekord tymczasowy (mniej niż 20 kierowców)",
    "lg.best": "najszybszy sektor spośród wszystkich kierowców",
    "lg.pop": "Popularność: im dłuższy pasek, tym więcej kierowców w rankingu. Kolor paska to kolor klasy; pełny pasek = najpopularniejszy ranking tej klasy.",
    "lg.pend": "Żółty pasek: ranking tymczasowy, wciąż mniej niż 20 kierowców. Pasek zapełnia się do 20, potem ranking staje się ostateczny.",
    "lb.title": "Ranking",
    "lb.sub": "Najlepsze sektory rankingu na fioletowo · anonimowość to wybór każdego kierowcy",
    "lb.more": "Pokaż więcej",
    "col.driver": "Kierowca",
    "col.car": "Auto",
    "col.time": "Czas",
    "col.gap": "Strata",
    "col.version": "Wersja",
    "col.date": "Data",
    "byCar.title": "Według aut",
    "byCar.sub": "Od najlepszego okrążenia (początek paska) do mediany (kreska) dla każdego modelu",
    "versions.title": "Wersje gry",
    "versions.sub": "Każda aktualizacja i jej BoP mają własny ranking",
    "brakes.title": "Strefy hamowania społeczności",
    "brakes.sub": "Gdzie hamuje {n} kierowców na swoim najszybszym okrążeniu.",
    "brakes.wait": "Za mało udostępnionych okrążeń",
    "brakes.waitD": "Na razie kierowcy: {n} z {min}. Aby dołączyć: aplikacja w wersji co najmniej 1.2.1, włączone udostępnianie i jedno czyste okrążenie na suchym torze.",
    "brakes.pick": "Wybierz klasę, aby zobaczyć jej strefy hamowania.",
    "brakes.corner": "Zakręt",
    "brakes.speed": "Prędkość",
    "brakes.dist": "Dystans",
    "brakes.spread": "Rozrzut",
    "brakes.spreadTip": "Różnica między kierowcami hamującymi wcześnie i późno",
    "share.title": "Udostępnij tę stronę",
    "share.copy": "Kopiuj link",
    "share.copied": "Link skopiowany",
    "versions.all": "Wszystkie",
    "find.ph": "Znajdź kierowcę w tym rankingu…",
    "find.none": "Brak kierowcy o tej nazwie w tej kombinacji.",
    "find.matches": "Wyniki: {n}",
    "search.ph": "Szukaj kierowcy…",
    "search.none": "Nie znaleziono kierowcy",
    "search.combos": "Kombinacje: {n}",
    "profile.kicker": "Profil kierowcy",
    "profile.sub": "Najlepsze okrążenie i pozycja w każdej kombinacji (wszystkie wersje)",
    "profile.none": "Nie znaleziono kierowcy (może być anonimowy).",
    "profile.positions": "Pozycje według kombinacji",
    "profile.k.combos": "Przejechane kombinacje",
    "profile.k.ranked": "Ostateczne (20+ kierowców)",
    "profile.k.records": "Rekordy",
    "profile.k.podiums": "Podia",
    "profile.k.best": "Najlepsza pozycja",
    "col.where": "Miejsce w stawce",
    "col.gapFirst": "Strata do P1",
    "provisional.short": "tymczasowy ({n}/20)",
    "col.track": "Tor",
    "col.class": "Klasa",
    "col.rank": "Pozycja",
    "col.top": "Top",
    "f.toggle": "Filtry",
    "search.open": "Szukaj kierowcy",
    "f.circuit": "Tor",
    "f.layout": "Układ",
    "f.class": "Klasa",
    "f.car": "Auto",
    "f.session": "Sesja",
    "f.mode": "Tryb",
    "f.version": "Wersja",
    "f.all": "Wszystkie",
    "f.allF": "Wszystkie",
    "f.allClasses": "Wszystkie klasy",
    "trk.mod": "Nieoficjalny", "trk.mods": "Tory nieoficjalne", "trk.modTip": "Tor nieoficjalny (mod) to tor stworzony przez graczy, instalowany obok torów samej gry.", "home.allClasses": "Ranking toru, wszystkie klasy",
    "f.race": "Wyścig",
    "f.qualify": "Kwalifikacje",
    "f.practice": "Trening",
    "f.online": "Online",
    "f.offline": "Offline",
    "f.latest": "Najnowsza",
    "f.several": "Kilka",
    "anon": "Kierowca {tag}",
    "notFound": "W tej kombinacji nie udostępniono jeszcze żadnego okrążenia.",
    "back": "Wróć do torów",
    "latest": "bieżąca",
    "f.search": "Szukaj…",
    "inline.open": "Strona rankingu",
    "inline.more": "Zobacz wszystkich kierowców ({n})",
    "col.detail": "Szczegóły",
    "col.compare": "Porównaj",
    "profile.open": "Otwórz profil (kombinacje tego kierowcy w porównaniu z twoimi)",
    "profile.you": "Ty",
    "profile.vsGap": "Twoja różnica",
    "profile.ahead": "Jesteś z przodu w <b>{a} / {n}</b> wspólnych kombinacji.",
    "profile.noCommon": "Nie macie wspólnych kombinacji.",
    "profile.compare": "Porównaj",
    "cmp.tip": "Porównaj z tym kierowcą",
    "cmp.title": "Porównanie kierowców",
    "cmp.close": "Zamknij",
    "cmp.gap": "Różnica",
    "cmp.sectors": "Skąd bierze się różnica",
    "cmp.detail": "Najlepsze okrążenie",
    "cmp.behind": "{name} traci <b>{gap} s</b> na okrążeniu, <b>z czego {part} s w {sector}</b>.",
    "cmp.behindOnly": "{name} traci <b>{gap} s</b> na okrążeniu.",
    "cmp.gains": "W {sector} jest odwrotnie: szybciej o <b>{gain} s</b>.",
    "cmp.tie": "Taki sam czas okrążenia.",
    "cmp.optimal": "Okrążenie idealne (najlepsze sektory)",
    "cmp.median": "Tempo mediany",
    "cmp.spread": "Regularność (mediana − najlepszy)",
    "cmp.vmax": "Prędkość maks.",
    "cmp.tyres": "Opony",
    "cmp.session": "Sesja",
    "cmp.sessions": "Sesje w tej kombinacji",
    "cmp.laps": "Ważne okrążenia w tej kombinacji",
    "cmp.diffClass": "Różne klasy: różnica jest tylko orientacyjna.",
    "cmp.diffVersion": "Różne wersje gry ({a} / {b}): balans mógł się zmienić.",
    "cmp.context": "Kontekst",
    "cmp.with": "Porównaj: {name} i…", "cmp.other": "Inny kierowca", "cmp.change": "Wybierz innego kierowcę", "cmp.noTarget": "Ten kierowca nie ma czasu w tym rankingu przy tych filtrach.", "cmp.alone": "Jedyny kierowca w tym rankingu: nie ma z kim porównać.",
    "cmp.you": "ty",
    "nav.features": "Funkcje",
    "nav.community": "Rankingi",
    "nav.setups": "Setupy",
    "nav.liveries": "Malowania", "lv.title": "Oficjalne malowania", "lv.lead": "Nasze auta do Le Mans Ultimate w kolorach aplikacji, z Derekiem i Niną, twoimi inżynierami wyścigowymi, na pokładzie.", "lv.free": "Do swobodnego użytku w twoich wyścigach. Każde auto otwiera swoją stronę w RaceControl.", "lv.all": "Wszystkie", "lv.open": "Zobacz w RaceControl", "lv.count1": "1 malowanie", "lv.count": "Malowania: {n}", "lv.more": "Kolejne auta w drodze: malowania publikujemy stopniowo.",
    "nav.screenshots": "Zrzuty",
    "nav.install": "Instalacja",
    "nav.faq": "FAQ",
    "nav.changelog": "Nowości",
    "nav.download": "Pobierz",
    "footer.soloTip": "Słowo od twórcy",
    "footer.solo": "Jeden pasjonat, w pojedynkę, wieczorami po pracy — i nie programista z zawodu. Innymi słowy, błędy jeszcze się trafiają: potraktuj aplikację tak, jakby była na okrążeniu testowym. Trafisz na jakiś? Zgłoś go, to najpewniejszy sposób, żeby zniknął.",
    "footer.noCookie": "Ta strona nie używa plików cookie i nie zbiera żadnych danych osobowych odwiedzających.",
    "footer.releases": "Wydania",
    "footer.issues": "Zgłoś błąd",
  },
  ru: {
    "meta.comboTitleAll": "Рейтинг LMU {course} — все классы | LMU Stats Viewer",
    "meta.comboDescAll": "Лучшие времена круга Le Mans Ultimate на трассе {course}, все классы: рейтинг сообщества, распределение времён и отрывы по машинам.",
    "meta.lbTitle": "Рейтинги LMU — времена круга Le Mans Ultimate по трассам и классам | LMU Stats Viewer",
    "meta.lbDesc": "Рейтинги сообщества Le Mans Ultimate (LMU): лучшие времена круга по трассам, классам (Hypercar, LMP2, LMP3, LMGT3), машинам и версиям игры. Времена берутся из файлов самой игры.",
    "meta.comboTitle": "Рейтинг LMU {course} {class} — лучшие времена круга | LMU Stats Viewer",
    "meta.comboDesc": "Лучшие времена круга Le Mans Ultimate на трассе {course} в классе {class}: рейтинг сообщества, распределение времён и отрывы по машинам.",
    "meta.pilotTitle": "{name} — профиль пилота LMU | LMU Stats Viewer",
    "meta.pilotDesc": "{name}: лучшие круги и места в рейтингах сообщества Le Mans Ultimate.",
    "su.title": "Сетапы сообщества",
    "su.lead": "Сетапы, опубликованные пилотами LMU Stats Viewer, по каждой машине, с лучшим кругом, который они на них проехали.",
    "su.privacy": "Сетап публикуется, только если пилот сам делает это в приложении (setup sheet › Share). Его личные заметки и путь установки никогда не отправляются.",
    "su.soonK": "Доступно с 1.2",
    "su.soonT": "Пока никто не поделился сетапом",
    "su.soonD": "Обмен сетапами появился в версии 1.2. Включи в приложении участие в рейтингах, открой сетап и нажми «Поделиться»: твой станет первым на этой странице.",
    "su.soon1": "По каждой машине и трассе, с лучшим кругом, показанным на каждом сетапе.",
    "su.soon2": "Установка с сайта в нужную папку в один клик, через приложение.",
    "su.soon3": "Твои личные заметки никуда не уходят: публикуется только сетап, и только по твоему желанию.",
    "su.soonDl": "Установить приложение",
    "su.soonDiscord": "Узнать о выходе в Discord",
    "su.tests": "Показаны тестовые публикации (адрес с ?tests=1): другие посетители их не видят.",
    "su.f.car": "Машина",
    "su.f.track": "Трасса",
    "su.all": "Все",
    "su.allTracks": "Все",
    "su.by": "от",
    "su.versions": "Версии: {n}",
    "su.dl1": "1 скачивание",
    "su.dls": "Скачивания: {n}",
    "su.openApp": "Открыть в приложении",
    "su.noAppT": "Ничего не открылось?",
    "su.noAppD": "Сетапы сообщества устанавливаются только через LMU Stats Viewer 1.2 или новее на этом ПК. Установи приложение (бесплатно) и нажми кнопку ещё раз.",
    "su.openAppTip": "LMU Stats Viewer 1.2 или новее: сетап сохраняется в нужную папку под именем, которое ты выберешь.",
    "su.bestLap": "Лучший круг на этом сетапе",
    "su.gameVer": "Версия игры",
    "su.col.setup": "Сетап",
    "su.col.type": "Тип",
    "su.col.dl": "Скачивания",
    "su.count": "Сетапы: {n}",
    "su.count1": "1 сетап",
    "su.emptyT": "Сетапов пока нет",
    "su.emptyD": "Здесь появятся сетапы, которыми поделились из приложения.",
    "su.hint": "Сетапы загружаются через приложение LMU Stats Viewer (бесплатное): кнопка «Открыть в приложении» сохраняет сетап в нужную папку под именем, которое ты выберешь.",
    "home.title": "Рейтинги сообщества",
    "home.lead": "Лучшие круги пилотов LMU Stats Viewer по трассам и классам. Нажми на время круга, чтобы открыть полный рейтинг.",
    "home.trust": "Времена берутся из файлов самой игры: ничего не вводится вручную.",
    "su.colSetup": "Сетап",
    "su.colLaps": "Пройдено",
    "su.colAuthor": "Автор",
    "su.colDl": "Скач.",
    "su.laps": "Круги: {n}",
    "su.lap1": "1 круг",
    "su.wet": "на мокрой: {n}",
    "su.clean": "из них чистых: {n}",
    "su.lapsTip": "Круги, пройденные автором на этом сетапе; приложение определяет их прямо на трассе",
    "home.me": "Моя страница пилота",
    "home.board": "Все рейтинги",
    "home.count": "Рейтинги: {n}",
    "home.count1": "1 рейтинг",
    "view.grid": "По трассам",
    "view.list": "Список",
    "sort.popular": "Популярные",
    "sort.az": "A → Z",
    "mx.legend": "Популярность: число пилотов по сравнению с самым популярным рейтингом того же класса. Рейтинг остаётся предварительным, пока в нём меньше 20 пилотов.",
    "col.recordCar": "Машина",
    "col.recordDriver": "Рекордсмен",
    "col.pop": "Популярность",
    "home.pending": "Предварительно: {n} / 20 пилотов",
    "home.open": "Рейтинг",
    "nav.share": "Поделиться кругами",
    "stat.drivers": "Пилоты",
    "stat.sessions": "Отправленные сессии",
    "stat.layouts": "Трассы",
    "stat.layoutsSub": "Конфигурации: {n}",
    "stat.ranked": "Рейтинги",
    "stat.week": "+{n} за неделю",
    "stat.rankedSub": "{n} с 20+ пилотами",
    "stat.live": "Обновляется в реальном времени",
    "drivers": "пил.",
    "driver1": "пил.",
    "search": "Найти трассу…",
    "noResult": "Такой трассы нет.",
    "f.reset": "Сбросить",
    "how.kicker": "Участвовать",
    "how.title": "Четыре шага, и всё под твоим контролем",
    "how.0t": "Установи приложение",
    "how.0d": "LMU Stats Viewer для Windows 10 и 11. Он читает твои результаты прямо из файлов игры: вводить ничего не нужно.",
    "how.0cta": "Скачать приложение",
    "how.1t": "Включи обмен",
    "how.1d": "В приложении: Settings → Community. Перед подтверждением ты видишь, что именно будет отправлено.",
    "how.2t": "Выезжай на трассу",
    "how.2d": "После каждой сессии твой лучший зачётный круг отправляется автоматически. Круги других пилотов — никогда.",
    "how.3t": "Сравнивай",
    "how.3d": "Твоя позиция на каждой комбинации, в приложении и здесь: по классу, машине и версии.",
    "privacy": "Без твоего согласия ничего не уходит. Тебя видно под именем пилота из LMU, со страной и аватаром Steam, или анонимно, как решишь. Один клик в приложении удаляет все твои данные с сервера.",
    "empty.title": "Рейтинги открываются",
    "empty.text": "Кругов пока никто не отправил. Установи приложение и включи обмен, чтобы оказаться среди первых.",
    "offline": "Сервис сейчас не отвечает. Попробуй ещё раз через несколько минут.",
    "maint.title": "Идёт обновление",
    "maint.text": "Сайт может быть ненадолго недоступен. Круги, отправленные из приложения, сохраняются и автоматически уйдут повторно.",
    "footer.tagline": "Сделано для сообщества Le Mans Ultimate.",
    "footer.legal": "Лицензия MIT · LMU Stats Viewer не связан со Studio 397 или Le Mans Ultimate. Эталонные времена взяты у OhneSpeed и показаны с указанием источника.",
    "crumbs": "Рейтинги",
    "provisional": "Предварительный рейтинг: {n} / 20 пилотов. Цифры уточняются по мере поступления новых кругов.",
    "kpi.drivers": "Пилоты",
    "kpi.best": "Лучший круг",
    "kpi.p10": "Топ 10%",
    "kpi.median": "Медиана",
    "kpi.laps": "Зачётные круги",
    "hist.title": "Распределение пилотов",
    "hist.sub": "Каждый столбец показывает, у скольких пилотов лучший круг попал в этот интервал 0,5 с. Слева самые быстрые, справа самые медленные.",
    "hist.fast": "← быстрее",
    "hist.slow": "медленнее →",
    "hist.axisY": "пилоты",
    "hist.top10": "Топ 10%",
    "hist.median": "Медиана",
    "hist.p90": "90%",
    "hist.bar": "Пилоты: {n}, от {a} до {b}",
    "hist.you": "Ты",
    "me.btn": "Моя позиция",
    "me.title": "Твоя позиция",
    "me.noneFor": "{name}, у тебя нет времени в этом рейтинге с этими фильтрами.", "me.notMe": "Это не я", "me.noTimeHere": "Здесь нет времени",
    "me.unknown": "Открой этот рейтинг из приложения (Leaderboards → View on the site) или нажми «Это я» в своём профиле пилота.",
    "me.set": "Это я",
    "me.pickPh": "Твоё имя пилота в LMU…",
    "me.pickNone": "На сайте нет пилота с таким именем (анонимных пилотов по имени не найти).",
    "me.saved": "Сохранено: твоя строка будет закреплена вверху рейтингов.",
    "me.clear": "Забыть",
    "me.jump": "Показать мою позицию",
    "me.where": "Где ты",
    "coffee": "Угости меня кофе",
    "calc.title": "Чего стоит твоё время?",
    "calc.sub": "Введи время круга, чтобы узнать своё место. Приложение делает это само после каждой сессии.",
    "calc.first": "Лучшее время",
    "calc.last": "Последний",
    "calc.nth": "{n}-е",
    "calc.bottom": "Нижние {pct}%",
    "calc.top": "Топ {pct}%",
    "calc.of": "из {n} пил.",
    "calc.rank": "Место",
    "calc.gapBest": "Отрыв от лучшего",
    "calc.gapMedian": "Отрыв от медианы",
    "lg.title": "Что означают цвета",
    "lg.record": "рекорд рейтинга",
    "lg.prov": "предварительный рекорд (меньше 20 пилотов)",
    "lg.best": "лучший сектор среди всех пилотов",
    "lg.pop": "Популярность: чем длиннее полоса, тем больше пилотов в рейтинге. Её цвет — цвет класса; полная полоса = самый популярный рейтинг этого класса.",
    "lg.pend": "Жёлтая полоса: предварительный рейтинг, пока меньше 20 пилотов. Она заполняется до 20, после чего рейтинг становится окончательным.",
    "lb.title": "Рейтинг",
    "lb.sub": "Лучшие секторы рейтинга выделены фиолетовым · анонимность каждый пилот выбирает сам",
    "lb.more": "Показать ещё",
    "col.driver": "Пилот",
    "col.car": "Машина",
    "col.time": "Время",
    "col.gap": "Отрыв",
    "col.version": "Версия",
    "col.date": "Дата",
    "byCar.title": "По машинам",
    "byCar.sub": "От лучшего круга (начало полосы) до медианы (отметка) для каждой модели",
    "versions.title": "Версии игры",
    "versions.sub": "У каждого обновления и его BoP свой рейтинг",
    "brakes.title": "Зоны торможения сообщества",
    "brakes.sub": "Где тормозят пилоты на своём быстрейшем круге (пилотов: {n}).",
    "brakes.wait": "Пока мало отправленных кругов",
    "brakes.waitD": "Пилотов пока: {n} из {min}. Чтобы участвовать: приложение версии 1.2.1 или новее, включённая отправка данных и один чистый круг по сухой трассе.",
    "brakes.pick": "Выбери класс, чтобы увидеть его зоны торможения.",
    "brakes.corner": "Поворот",
    "brakes.speed": "Скорость",
    "brakes.dist": "Дистанция",
    "brakes.spread": "Разброс",
    "brakes.spreadTip": "Разница между теми, кто тормозит рано, и теми, кто тормозит поздно",
    "share.title": "Поделиться страницей",
    "share.copy": "Копировать ссылку",
    "share.copied": "Ссылка скопирована",
    "versions.all": "Все",
    "find.ph": "Найти пилота в этом рейтинге…",
    "find.none": "На этой комбинации нет пилота с таким именем.",
    "find.matches": "Результаты: {n}",
    "search.ph": "Найти пилота…",
    "search.none": "Пилот не найден",
    "search.combos": "Комбинации: {n}",
    "profile.kicker": "Профиль пилота",
    "profile.sub": "Лучший круг и позиция пилота на каждой комбинации (все версии)",
    "profile.none": "Пилот не найден (возможно, он анонимен).",
    "profile.positions": "Позиции по комбинациям",
    "profile.k.combos": "Пройдено комбинаций",
    "profile.k.ranked": "Окончательные (20+ пилотов)",
    "profile.k.records": "Рекорды",
    "profile.k.podiums": "Подиумы",
    "profile.k.best": "Лучшее место",
    "col.where": "Где он",
    "col.gapFirst": "Отрыв от P1",
    "provisional.short": "предварительно ({n}/20)",
    "col.track": "Трасса",
    "col.class": "Класс",
    "col.rank": "Позиция",
    "col.top": "Топ",
    "f.toggle": "Фильтры",
    "search.open": "Найти пилота",
    "f.circuit": "Трасса",
    "f.layout": "Конфигурация",
    "f.class": "Класс",
    "f.car": "Машина",
    "f.session": "Сессия",
    "f.mode": "Режим",
    "f.version": "Версия",
    "f.all": "Все",
    "f.allF": "Все",
    "f.allClasses": "Все классы",
    "trk.mod": "Неофициальная", "trk.mods": "Неофициальные трассы", "trk.modTip": "Неофициальная трасса (мод) — это трасса, сделанная игроками и установленная поверх трасс самой игры.", "home.allClasses": "Рейтинг трассы, все классы",
    "f.race": "Гонка",
    "f.qualify": "Квалификация",
    "f.practice": "Практика",
    "f.online": "Онлайн",
    "f.offline": "Офлайн",
    "f.latest": "Последняя",
    "f.several": "Несколько",
    "anon": "Пилот {tag}",
    "notFound": "На этой комбинации пока никто не отправил круг.",
    "back": "Назад к трассам",
    "latest": "текущая",
    "f.search": "Поиск…",
    "inline.open": "Страница рейтинга",
    "inline.more": "Показать всех пилотов ({n})",
    "col.detail": "Подробнее",
    "col.compare": "Сравнить",
    "profile.open": "Открыть профиль (комбинации пилота в сравнении с твоими)",
    "profile.you": "Ты",
    "profile.vsGap": "Твой отрыв",
    "profile.ahead": "Общие комбинации, где ты впереди: <b>{a} / {n}</b>.",
    "profile.noCommon": "Общих с тобой комбинаций нет.",
    "profile.compare": "Сравнить",
    "cmp.tip": "Сравнить с этим пилотом",
    "cmp.title": "Сравнение пилотов",
    "cmp.close": "Закрыть",
    "cmp.gap": "Отрыв",
    "cmp.sectors": "Где набегает разница",
    "cmp.detail": "Лучший круг",
    "cmp.behind": "{name} теряет <b>{gap} с</b> за круг, из них <b>{part} с в {sector}</b>.",
    "cmp.behindOnly": "{name} теряет <b>{gap} с</b> за круг.",
    "cmp.gains": "В {sector} наоборот: быстрее на <b>{gain} с</b>.",
    "cmp.tie": "Одинаковое время круга.",
    "cmp.optimal": "Идеальный круг (лучшие секторы)",
    "cmp.median": "Медианный темп",
    "cmp.spread": "Стабильность (медиана − лучший)",
    "cmp.vmax": "Макс. скорость",
    "cmp.tyres": "Шины",
    "cmp.session": "Сессия",
    "cmp.sessions": "Сессий на этой комбинации",
    "cmp.laps": "Зачётных кругов на этой комбинации",
    "cmp.diffClass": "Разные классы: отрыв лишь ориентировочный.",
    "cmp.diffVersion": "Разные версии игры ({a} / {b}): баланс мог измениться.",
    "cmp.context": "Контекст",
    "cmp.with": "Сравнить: {name} и…", "cmp.other": "Другой пилот", "cmp.change": "Выбрать другого пилота", "cmp.noTarget": "У этого пилота нет времени в этом рейтинге с этими фильтрами.", "cmp.alone": "Единственный пилот в этом рейтинге: сравнивать не с кем.",
    "cmp.you": "ты",
    "nav.features": "Возможности",
    "nav.community": "Рейтинги",
    "nav.setups": "Сетапы",
    "nav.liveries": "Ливреи", "lv.title": "Официальные ливреи", "lv.lead": "Наши машины для Le Mans Ultimate в цветах приложения, с Дереком и Ниной, вашими гоночными инженерами, на борту.", "lv.free": "Свободно используйте их в своих гонках. Каждая машина открывает свою страницу на RaceControl.", "lv.all": "Все", "lv.open": "Открыть на RaceControl", "lv.count1": "1 ливрея", "lv.count": "Ливреи: {n}", "lv.more": "Скоро будут и другие машины: ливреи публикуются постепенно.",
    "nav.screenshots": "Скриншоты",
    "nav.install": "Установка",
    "nav.faq": "FAQ",
    "nav.changelog": "Что нового",
    "nav.download": "Скачать",
    "footer.soloTip": "Пара слов от разработчика",
    "footer.solo": "Один энтузиаст, в одиночку, вечерами после работы, и даже не разработчик по профессии. Так что баги ещё есть: считай, что приложение на обкаточном круге. Нашёлся баг? Сообщи о нём: это самый верный способ от него избавиться.",
    "footer.noCookie": "Этот сайт не использует cookie и не собирает персональных данных о посетителях.",
    "footer.releases": "Релизы",
    "footer.issues": "Сообщить о баге",
  },
  nl: {
    "meta.comboTitleAll": "LMU-ranglijst {course} — alle klassen | LMU Stats Viewer",
    "meta.comboDescAll": "De snelste rondetijden in Le Mans Ultimate op {course}, alle klassen: community-ranglijst, verdeling van de rondetijden en verschillen per auto.",
    "meta.lbTitle": "LMU-ranglijsten — rondetijden in Le Mans Ultimate per circuit en klasse | LMU Stats Viewer",
    "meta.lbDesc": "Community-ranglijsten voor Le Mans Ultimate (LMU): de snelste rondetijden per circuit, klasse (Hypercar, LMP2, LMP3, LMGT3), auto en gameversie. Tijden gelezen uit de bestanden van de game zelf.",
    "meta.comboTitle": "LMU-ranglijst {course} {class} — snelste rondetijden | LMU Stats Viewer",
    "meta.comboDesc": "De snelste rondetijden in Le Mans Ultimate op {course} in {class}: community-ranglijst, verdeling van de rondetijden en verschillen per auto.",
    "meta.pilotTitle": "{name} — LMU-rijdersprofiel | LMU Stats Viewer",
    "meta.pilotDesc": "Snelste ronden en posities van {name} in de community-ranglijsten van Le Mans Ultimate.",
    "su.title": "Community-setups",
    "su.lead": "Setups die LMU Stats Viewer-rijders hebben gepubliceerd, auto voor auto, met de snelste ronde die ze ermee reden.",
    "su.privacy": "Een setup wordt alleen gepubliceerd als de rijder dat zelf doet in de app (setup sheet › Share). Persoonlijke notities en het installatiepad worden nooit verstuurd.",
    "su.soonK": "Beschikbaar in 1.2",
    "su.soonT": "Nog geen setups gedeeld",
    "su.soonD": "Setups delen kwam met versie 1.2. Zet in de app het delen van ranglijsten aan, open een setup en klik op Delen: de jouwe is de eerste op deze pagina.",
    "su.soon1": "Auto voor auto, circuit voor circuit, met de snelste ronde die met elke setup is gereden.",
    "su.soon2": "Met de app in één klik vanaf de site op de juiste plek geïnstalleerd.",
    "su.soon3": "Je persoonlijke notities blijven bij jou: alleen de setup wordt gepubliceerd, en alleen als jij daarvoor kiest.",
    "su.soonDl": "De app installeren",
    "su.soonDiscord": "Melding krijgen via Discord",
    "su.tests": "Testpublicaties worden getoond (adres met ?tests=1): andere bezoekers zien ze niet.",
    "su.f.car": "Auto",
    "su.f.track": "Circuit",
    "su.all": "Alle",
    "su.allTracks": "Alle",
    "su.by": "door",
    "su.versions": "{n} versies",
    "su.dl1": "1 download",
    "su.dls": "{n} downloads",
    "su.openApp": "Openen in de app",
    "su.noAppT": "Gebeurt er niets?",
    "su.noAppD": "Community-setups installeer je alleen met LMU Stats Viewer 1.2 of nieuwer, op deze pc. Installeer de app (gratis) en klik daarna opnieuw op de knop.",
    "su.openAppTip": "LMU Stats Viewer 1.2 of nieuwer: de setup wordt op de juiste plek opgeslagen, onder de naam die jij kiest.",
    "su.bestLap": "Snelste ronde met deze setup",
    "su.gameVer": "Gameversie",
    "su.col.setup": "Setup",
    "su.col.type": "Type",
    "su.col.dl": "Downloads",
    "su.count": "{n} setups",
    "su.count1": "1 setup",
    "su.emptyT": "Nog geen setup gepubliceerd",
    "su.emptyD": "Setups die vanuit de app worden gedeeld, verschijnen hier.",
    "su.hint": "Setups haal je op met de app LMU Stats Viewer (gratis): de knop “Openen in de app” slaat de setup op de juiste plek op, onder de naam die jij kiest.",
    "home.title": "Community-ranglijsten",
    "home.lead": "De snelste ronden van LMU Stats Viewer-rijders, per circuit en klasse. Klik op een rondetijd om de volledige ranglijst te openen.",
    "home.trust": "Tijden gelezen uit de bestanden van de game zelf: niets wordt met de hand ingevoerd.",
    "su.colSetup": "Setup",
    "su.colLaps": "Gereden",
    "su.colAuthor": "Auteur",
    "su.colDl": "Downl.",
    "su.laps": "{n} ronden",
    "su.lap1": "1 ronde",
    "su.wet": "nat {n}",
    "su.clean": "waarvan {n} schoon",
    "su.lapsTip": "Ronden die de auteur met deze setup heeft gereden, op de baan gedetecteerd door de app",
    "home.me": "Mijn rijderspagina",
    "home.board": "Alle ranglijsten",
    "home.count": "{n} ranglijsten",
    "home.count1": "1 ranglijst",
    "view.grid": "Per circuit",
    "view.list": "Lijst",
    "sort.popular": "Meest gereden",
    "sort.az": "A → Z",
    "mx.legend": "Populariteit: aantal rijders, vergeleken met de meest gereden ranglijst van dezelfde klasse. Een ranglijst blijft voorlopig tot er 20 rijders in staan.",
    "col.recordCar": "Auto",
    "col.recordDriver": "Recordhouder",
    "col.pop": "Populariteit",
    "home.pending": "Voorlopig: {n} / 20 rijders",
    "home.open": "Ranglijst",
    "nav.share": "Mijn ronden delen",
    "stat.drivers": "Rijders",
    "stat.sessions": "Gedeelde sessies",
    "stat.layouts": "Circuits",
    "stat.layoutsSub": "{n} layouts",
    "stat.ranked": "Ranglijsten",
    "stat.week": "+{n} deze week",
    "stat.rankedSub": "{n} met 20+ rijders",
    "stat.live": "Live bijgewerkt",
    "drivers": "rijders",
    "driver1": "rijder",
    "search": "Zoek een circuit…",
    "noResult": "Geen circuit gevonden.",
    "f.reset": "Wissen",
    "how.kicker": "Meedoen",
    "how.title": "Vier stappen, en jij houdt de controle",
    "how.0t": "Installeer de app",
    "how.0d": "LMU Stats Viewer, voor Windows 10 en 11. De app leest je resultaten rechtstreeks uit de gamebestanden: je hoeft niets in te voeren.",
    "how.0cta": "De app downloaden",
    "how.1t": "Zet delen aan",
    "how.1d": "In de app: Settings → Community. Je ziet precies wat er wordt verstuurd voordat je bevestigt.",
    "how.2t": "Rijd",
    "how.2d": "Na elke sessie wordt je snelste geldige ronde automatisch verstuurd. Nooit de ronden van andere rijders.",
    "how.3t": "Vergelijk",
    "how.3d": "Je positie op elke combo, in de app en hier, per klasse, auto en versie.",
    "privacy": "Er wordt niets verstuurd zonder jouw toestemming. Je verschijnt onder je LMU-rijdersnaam, met je land en je Steam-avatar, of je blijft anoniem: jij kiest. Met één klik in de app verwijder je al je gegevens van de server.",
    "empty.title": "De ranglijsten gaan van start",
    "empty.text": "Er zijn nog geen ronden gedeeld. Installeer de app en zet delen aan om er als een van de eersten bij te zijn.",
    "offline": "De dienst reageert op dit moment niet. Probeer het over een paar minuten opnieuw.",
    "maint.title": "Update bezig",
    "maint.text": "De site is mogelijk even niet beschikbaar. Ronden die vanuit de app worden gedeeld, blijven bewaard en worden automatisch opnieuw verstuurd.",
    "footer.tagline": "Gemaakt voor de Le Mans Ultimate-community.",
    "footer.legal": "MIT-licentie · LMU Stats Viewer is niet verbonden aan Studio 397 of Le Mans Ultimate. De referentietijden komen van OhneSpeed en worden met bronvermelding getoond.",
    "crumbs": "Ranglijsten",
    "provisional": "Voorlopige ranglijst: {n} / 20 rijders. De cijfers worden betrouwbaarder naarmate er meer ronden worden gedeeld.",
    "kpi.drivers": "Rijders",
    "kpi.best": "Snelste ronde",
    "kpi.p10": "Top 10%",
    "kpi.median": "Mediaan",
    "kpi.laps": "Geldige ronden",
    "hist.title": "Waar de rijders staan",
    "hist.sub": "Elke balk telt de rijders van wie de snelste ronde in dat blok van 0,5 s valt. Links de snelsten, rechts de langzaamsten.",
    "hist.fast": "← sneller",
    "hist.slow": "langzamer →",
    "hist.axisY": "rijders",
    "hist.top10": "Top 10%",
    "hist.median": "Mediaan",
    "hist.p90": "90%",
    "hist.bar": "{n} rijder(s) tussen {a} en {b}",
    "hist.you": "Jij",
    "me.btn": "Mijn positie",
    "me.title": "Jouw positie",
    "me.noneFor": "{name}, je hebt met deze filters geen tijd in deze ranglijst.", "me.notMe": "Dat ben ik niet", "me.noTimeHere": "Hier geen tijd",
    "me.unknown": "Open deze ranglijst vanuit de app (Leaderboards → View on the site), of klik op “Dit ben ik” op je rijdersprofiel.",
    "me.set": "Dit ben ik",
    "me.pickPh": "Je LMU-rijdersnaam…",
    "me.pickNone": "Geen rijder met die naam op de site (anonieme rijders zijn niet op naam te vinden).",
    "me.saved": "Opgeslagen: je rij wordt bovenaan de ranglijsten vastgezet.",
    "me.clear": "Vergeten",
    "me.jump": "Mijn positie tonen",
    "me.where": "Waar je staat",
    "coffee": "Trakteer me op een koffie",
    "calc.title": "Waar staat jouw tijd?",
    "calc.sub": "Typ een rondetijd om te zien waar je staat — de app doet het automatisch na elke sessie.",
    "calc.first": "Snelste tijd",
    "calc.last": "Laatste",
    "calc.nth": "{n}e",
    "calc.bottom": "Onderste {pct}%",
    "calc.top": "Top {pct}%",
    "calc.of": "van {n} rijders",
    "calc.rank": "Positie",
    "calc.gapBest": "Verschil met snelste",
    "calc.gapMedian": "Verschil met mediaan",
    "lg.title": "Wat de kleuren betekenen",
    "lg.record": "record van de ranglijst",
    "lg.prov": "voorlopig record (minder dan 20 rijders)",
    "lg.best": "snelste sector van alle rijders",
    "lg.pop": "Populariteit: hoe langer de balk, hoe meer rijders de ranglijst telt. De kleur is die van de klasse; een volle balk = de populairste ranglijst van die klasse.",
    "lg.pend": "Gele balk: voorlopige ranglijst, nog minder dan 20 rijders. De balk loopt vol tot 20, daarna is de ranglijst definitief.",
    "lb.title": "Ranglijst",
    "lb.sub": "Beste sectoren van de ranglijst in paars · elke rijder kiest zelf of hij anoniem blijft",
    "lb.more": "Meer tonen",
    "col.driver": "Rijder",
    "col.car": "Auto",
    "col.time": "Tijd",
    "col.gap": "Verschil",
    "col.version": "Versie",
    "col.date": "Datum",
    "byCar.title": "Per auto",
    "byCar.sub": "Van snelste ronde (begin van de balk) tot mediaan (streepje) voor elk model",
    "versions.title": "Gameversies",
    "versions.sub": "Elke update en de bijbehorende BoP krijgen hun eigen ranglijst",
    "brakes.title": "Remzones van de community",
    "brakes.sub": "Waar {n} rijders remmen, in hun snelste ronde.",
    "brakes.wait": "Nog niet genoeg gedeelde ronden",
    "brakes.waitD": "Tot nu toe {n} van {min} rijders. Meedoen: app-versie 1.2.1 of nieuwer, delen ingeschakeld en één schone ronde op droog asfalt.",
    "brakes.pick": "Kies een klasse om de remzones te zien.",
    "brakes.corner": "Bocht",
    "brakes.speed": "Snelheid",
    "brakes.dist": "Afstand",
    "brakes.spread": "Spreiding",
    "brakes.spreadTip": "Verschil tussen rijders die vroeg en die laat remmen",
    "share.title": "Deze pagina delen",
    "share.copy": "Link kopiëren",
    "share.copied": "Link gekopieerd",
    "versions.all": "Alle",
    "find.ph": "Zoek een rijder in deze ranglijst…",
    "find.none": "Geen rijder met die naam op deze combo.",
    "find.matches": "Resultaten: {n}",
    "search.ph": "Zoek een rijder…",
    "search.none": "Geen rijder gevonden",
    "search.combos": "{n} combo’s",
    "profile.kicker": "Rijdersprofiel",
    "profile.sub": "Snelste ronde en positie op elke combo (alle versies)",
    "profile.none": "Rijder niet gevonden (mogelijk anoniem).",
    "profile.positions": "Posities per combo",
    "profile.k.combos": "Gereden combo’s",
    "profile.k.ranked": "Definitief (20+ rijders)",
    "profile.k.records": "Records",
    "profile.k.podiums": "Podiums",
    "profile.k.best": "Beste positie",
    "col.where": "Plek in het veld",
    "col.gapFirst": "Verschil met P1",
    "provisional.short": "voorlopig ({n}/20)",
    "col.track": "Circuit",
    "col.class": "Klasse",
    "col.rank": "Positie",
    "col.top": "Top",
    "f.toggle": "Filters",
    "search.open": "Een rijder zoeken",
    "f.circuit": "Circuit",
    "f.layout": "Layout",
    "f.class": "Klasse",
    "f.car": "Auto",
    "f.session": "Sessie",
    "f.mode": "Modus",
    "f.version": "Versie",
    "f.all": "Alle",
    "f.allF": "Alle",
    "f.allClasses": "Alle klassen",
    "trk.mod": "Onofficieel", "trk.mods": "Onofficiële circuits", "trk.modTip": "Een onofficieel circuit (mod) is een circuit dat door spelers is gemaakt en bovenop de eigen circuits van de game wordt geïnstalleerd.", "home.allClasses": "Circuitranglijst, alle klassen",
    "f.race": "Race",
    "f.qualify": "Kwalificatie",
    "f.practice": "Training",
    "f.online": "Online",
    "f.offline": "Offline",
    "f.latest": "Nieuwste",
    "f.several": "Meerdere",
    "anon": "Rijder {tag}",
    "notFound": "Er is nog geen ronde gedeeld op deze combo.",
    "back": "Terug naar de circuits",
    "latest": "huidig",
    "f.search": "Zoeken…",
    "inline.open": "Ranglijstpagina",
    "inline.more": "Alle {n} rijders bekijken",
    "col.detail": "Details",
    "col.compare": "Vergelijken",
    "profile.open": "Profiel openen (combo’s van deze rijder, vergeleken met die van jou)",
    "profile.you": "Jij",
    "profile.vsGap": "Jouw verschil",
    "profile.ahead": "Je ligt voor op <b>{a} / {n}</b> gemeenschappelijke combo’s.",
    "profile.noCommon": "Geen combo gemeenschappelijk met jou.",
    "profile.compare": "Vergelijken",
    "cmp.tip": "Vergelijken met deze rijder",
    "cmp.title": "Rijdersvergelijking",
    "cmp.close": "Sluiten",
    "cmp.gap": "Verschil",
    "cmp.sectors": "Waar het verschil ontstaat",
    "cmp.detail": "Snelste ronde",
    "cmp.behind": "{name} verliest <b>{gap} s</b> per ronde, waarvan <b>{part} s in {sector}</b>.",
    "cmp.behindOnly": "{name} verliest <b>{gap} s</b> per ronde.",
    "cmp.gains": "In {sector} is het andersom: <b>{gain} s</b> sneller.",
    "cmp.tie": "Dezelfde rondetijd.",
    "cmp.optimal": "Ideale ronde (beste sectoren)",
    "cmp.median": "Mediaan tempo",
    "cmp.spread": "Regelmaat (mediaan − beste)",
    "cmp.vmax": "Topsnelheid",
    "cmp.tyres": "Banden",
    "cmp.session": "Sessie",
    "cmp.sessions": "Sessies op deze combo",
    "cmp.laps": "Geldige ronden op deze combo",
    "cmp.diffClass": "Verschillende klassen: het verschil is slechts indicatief.",
    "cmp.diffVersion": "Verschillende gameversies ({a} / {b}): de balans kan zijn veranderd.",
    "cmp.context": "Context",
    "cmp.with": "{name} vergelijken met…", "cmp.other": "Een andere rijder", "cmp.change": "Andere rijder kiezen", "cmp.noTarget": "Deze rijder heeft met deze filters geen tijd in deze ranglijst.", "cmp.alone": "Enige rijder in deze ranglijst: niemand om mee te vergelijken.",
    "cmp.you": "jij",
    "nav.features": "Functies",
    "nav.community": "Ranglijsten",
    "nav.setups": "Setups",
    "nav.liveries": "Liveries", "lv.title": "Officiële liveries", "lv.lead": "Onze auto's voor Le Mans Ultimate in de kleuren van de app, met Derek en Nina, je race-engineers, aan boord.", "lv.free": "Vrij te gebruiken in je races. Elke auto opent zijn pagina op RaceControl.", "lv.all": "Alle", "lv.open": "Bekijk op RaceControl", "lv.count1": "1 livery", "lv.count": "{n} liveries", "lv.more": "Er komen meer auto's aan: de liveries verschijnen stap voor stap.",
    "nav.screenshots": "Screenshots",
    "nav.install": "Installatie",
    "nav.faq": "FAQ",
    "nav.changelog": "Nieuw",
    "nav.download": "Downloaden",
    "footer.soloTip": "Een woordje van de ontwikkelaar",
    "footer.solo": "Eén liefhebber, in zijn eentje, ’s avonds na het werk — en geen ontwikkelaar van beroep. Er zitten dus nog bugs in: zie de app als een auto in zijn shakedownronde. Loop je er een tegen het lijf? Meld hem, dat is de zekerste manier om ervan af te komen.",
    "footer.noCookie": "Deze site plaatst geen cookies en verzamelt geen persoonsgegevens van bezoekers.",
    "footer.releases": "Releases",
    "footer.issues": "Een bug melden",
  },
};

// Italien : « combo » au féminin (usage courant chez les simracers italiens) ; « Modo »
// plutôt que « Modalità » pour s'accorder avec « Tutti » (f.all, partagé avec le circuit).
// Langues de l'app, par ordre alphabétique de leur nom : [code, drapeau, nom].
const LANG_LIST = [
  ["de", "de", "Deutsch"], ["en", "gb", "English"], ["es", "es", "Español"], ["fr", "fr", "Français"], ["it", "it", "Italiano"], ["nl", "nl", "Nederlands"],
  ["pl", "pl", "Polski"], ["pt", "br", "Português (Brasil)"], ["ru", "ru", "Русский"],
];
const LANGS = LANG_LIST.map(([code]) => code);
// Langue posée par boot.js avant le rendu (?lang=, choix mémorisé, navigateur, anglais).
let LANG = document.documentElement.dataset.lang || localStorage.getItem("lmu-lang-choice") || (navigator.language || "fr").slice(0, 2);
if (!LANGS.includes(LANG)) LANG = "en";

function t(key, vars = {}) {
  const s = (I18N[LANG] && I18N[LANG][key]) || I18N.en[key] || key;
  return s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ""));
}

/** Titre et description d'une page dont le contenu vient de l'API (combo, pilote). */
function setPageMeta(title, description) {
  document.title = title;
  const set = (sel, v) => document.querySelector(sel)?.setAttribute("content", v);
  set('meta[property="og:title"]', title);
  set('meta[name="description"]', description);
  set('meta[property="og:description"]', description);
}

/** Échappement HTML : obligatoire pour tout ce qui vient de l'API (noms de pilotes…). */
function esc(v) {
  return String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function fmtTime(s) {
  if (s == null || !isFinite(s)) return "—";
  const ms = Math.round(s * 1000);
  const m = Math.floor(ms / 60000);
  return `${m}:${((ms % 60000) / 1000).toFixed(3).padStart(6, "0")}`;
}
const fmtNum = (n) => Number(n ?? 0).toLocaleString(LANG);
const fmtDate = (iso) => {
  if (!iso) return "";
  const d = new Date(iso + "T12:00:00Z");
  return d.toLocaleDateString(LANG, { day: "2-digit", month: "2-digit", year: "numeric" });
};

async function api(route, query = {}) {
  const qs = new URLSearchParams(Object.entries(query).filter(([, v]) => v != null && v !== "")).toString();
  const res = await fetch(`/api/v1/${route}${qs ? "?" + qs : ""}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// ── Données partagées avec l'app : drapeaux (circuits.json) et visuels (cars.json) ──
let FLAGS = [];
/** Mots du nom des circuits non officiels (mods) : même liste que l'app (`unofficial` de circuits.json). */
let UNOFFICIAL = [];
let CARS = [];
let BRANDS = [];
/** Logos du jeu (`/logos/game/index.json`, comme l'app) : { slug: { light, mono } }. */
let GAME_LOGOS = {};
const dataReady = Promise.all([
  fetch("/data/circuits.json?v=5").then((r) => r.json()).then((d) => { FLAGS = Object.entries(d.flags || {}); UNOFFICIAL = d.unofficial || []; }).catch(() => {}),
  fetch("/data/cars.json?v=5").then((r) => r.json()).then((d) => { CARS = d.cars || []; BRANDS = Object.entries(d.brands || {}); }).catch(() => {}),
  fetch("/logos/game/index.json?v=1").then((r) => r.json()).then((d) => { GAME_LOGOS = d || {}; }).catch(() => {}),
]);
const slugify = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
function flagUrl(track) {
  const lower = (track || "").toLowerCase();
  const hit = FLAGS.find(([k]) => lower.includes(k));
  return hit ? `/flags/${hit[1]}.png` : null;
}
/** Circuit (ou tracé) de mod, absent du jeu. */
const isModTrack = (track) => { const lower = (track || "").toLowerCase(); return UNOFFICIAL.some((w) => lower.includes(w)); };
/**
 * Nom de tracé à afficher. Un mod qui remplace un circuit du jeu garde le nom du tracé
 * remplacé (« Nurburgring 24h » / « Lusail International Circuit ») : on montre le mod.
 */
const courseName = (track, course) => (!course || (isModTrack(track) && !isModTrack(course)) ? track : course);
/** Comparateur : circuits du jeu d'abord, non officiels en fin de liste. */
const modLast = (a, b) => isModTrack(a) - isModTrack(b);
const modBadge = (track) => (isModTrack(track) ? `<span class="mod-badge" title="${esc(t("trk.modTip"))}">${esc(t("trk.mod"))}</span>` : "");
/** Œil « Détail » (comme la colonne Détails de l'app) : ouvre le classement du combo. */
const ICON_EYE = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/><circle cx="12" cy="12" r="3"/></svg>';
const ICON_USERS = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>';
const detailLink = (url) => `<a class="eye-link" href="${esc(url)}" title="${esc(t("col.detail"))}" aria-label="${esc(t("col.detail"))}">${ICON_EYE}</a>`;
const flagImg = (track) => { const u = flagUrl(track); return u ? `<img class="flag-img" src="${u}" alt="">` : ""; };
/**
 * Logo de la marque (même table que l'app : `brands` de cars.json). Pas de photo de la
 * voiture : la livrée affichée ne serait pas celle avec laquelle le pilote a roulé.
 */
function brandSlug(car) {
  const lower = (car || "").toLowerCase().replace(/[\s_-]/g, "");
  const hit = BRANDS.find(([k]) => lower.includes(k.replace(/[\s_-]/g, "")));
  return hit ? hit[1].replace(/\.png$/, "") : null;
}
/**
 * Logo du jeu de la marque. Thème clair : version claire du jeu (deux images, la CSS
 * montre celle du thème : le changement de thème ne redessine pas les tableaux), ou
 * logo tout blanc inversé.
 */
const carImg = (car) => {
  const slug = brandSlug(car);
  const info = slug && GAME_LOGOS[slug];
  if (!info) return `<span class="brand-img"></span>`;
  const img = (file, cls) => `<img class="brand-img${cls}" src="/logos/game/${esc(file)}.webp" alt="" loading="lazy">`;
  if (info.light) return img(slug, " brand-on-dark") + img(`${slug}-light`, " brand-on-light");
  return img(slug, info.mono ? " brand-mono" : "");
};
// Visuel absent : on masque l'image (pas de gestionnaire en ligne, interdit par la CSP).
document.addEventListener("error", (e) => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement)) return;
  // Drapeau de pays inconnu : son code en texte ; avatar indisponible : retiré.
  if (img.classList.contains("cflag")) img.replaceWith(Object.assign(document.createElement("span"), { className: "cflag-txt", textContent: img.alt, title: img.title }));
  else if (img.classList.contains("av")) img.remove();
  else img.style.visibility = "hidden";
}, true);

/** Badge de classe (couleurs de l'app). */
/** Famille de classe (couleurs) : hyper, lmp2, lmp3, gt3, gte. */
/**
 * Nom de la classe tel que l'écrivent les menus de LMU (Hypercar, LMP2, LMP3, LMGT3, LMGTE,
 * Innovative). La valeur reçue de l'API (`GT3`, `GTE`, `Hyper`…) reste la clé des filtres et
 * des adresses : seul l'affichage change. Même table que `CAR_CLASS_LABELS` dans l'app.
 */
const CLASS_LABELS = { Hypercar: "Hypercar", Hyper: "Hypercar", LMP2_WEC: "LMP2", "LMP2 WEC": "LMP2", LMP2_ELMS: "LMP2 ELMS", "LMP2 ELMS": "LMP2 ELMS", LMP2: "LMP2", LMP3: "LMP3", GT3: "LMGT3", GTE: "LMGTE", Innovative: "Innovative" };
const classLabel = (c) => (c ? CLASS_LABELS[c] ?? c : c);
const classKey = (c) => (/hyper|lmh|lmdh/i.test(c) ? "hyper" : /p2/i.test(c) ? "lmp2" : /p3/i.test(c) ? "lmp3" : /gt3/i.test(c) ? "gt3" : /innov/i.test(c) ? "innov" : "gte");
function classBadge(c) {
  const k = classKey(c);
  return `<span class="cls cls-${k}">${esc(classLabel(c).toUpperCase())}</span>`;
}

/** Nom du pays dans la langue du site (« FR » → « France »). */
function regionName(code) {
  try {
    return new Intl.DisplayNames([LANG], { type: "region" }).of(code.toUpperCase()) || code;
  } catch {
    return code;
  }
}
/** Drapeau du pays du profil du jeu (« FR ») ; code en texte si le drapeau manque. */
function countryFlag(code) {
  if (!code || !/^[A-Za-z]{2,3}$/.test(code)) return "";
  const file = code.toLowerCase() === "uk" ? "gb" : code.toLowerCase();
  const name = regionName(code);
  return `<img class="cflag" src="/cflags/${esc(file)}.svg" alt="${esc(code.toUpperCase())}" title="${esc(name)}" loading="lazy">`;
}
/** Avatar Steam (pilotes qui l'ont choisi), relayé par le serveur. */
const avatarImg = (d, cls = "av") => (d.avatar && /^[0-9a-f]{40}$/.test(d.avatar) ? `<img class="${cls}" src="/api/v1/avatar/${d.avatar}" alt="" loading="lazy">` : "");
/** Sans avatar : initiales. Neutres dans les listes (`driverMarks`), à la couleur de la
 *  classe la plus jouée en grand (fiche pilote) ; même calcul que l'app. */
const initialsOf = (name) => {
  const w = String(name || "").trim().split(/[\s._-]+/).filter(Boolean).map((x) => Array.from(x));
  if (!w.length) return "";
  return (w.length > 1 ? w[0][0] + w[w.length - 1][0] : w[0].slice(0, 2).join("")).toUpperCase();
};
const hueOf = (key) => {
  let h = 0;
  for (const ch of String(key)) h = (h * 31 + ch.codePointAt(0)) % 360;
  return h;
};
const initialsBadge = (d, cls, carClass = "") =>
  `<span class="${cls} av-ini${carClass ? ` dot-${classKey(carClass)}` : ""}"${carClass ? "" : ` style="background:hsl(${hueOf(d.tag || d.name)} 55% 50%)"`} aria-hidden="true">${esc(initialsOf(d.name))}</span>`;
/**
 * Une seule image par pilote, comme dans l'app (`DriverMarks`) : avatar par-dessus les
 * initiales (elles réapparaissent s'il manque), drapeau du pays en pastille sur le coin.
 * Largeur fixe, vide pour un anonyme : les noms restent alignés.
 */
const driverMarks = (d) =>
  `<span class="dmarks">${d.name ? `<span class="dm-av"><span aria-hidden="true">${esc(initialsOf(d.name))}</span>${avatarImg(d)}</span>${countryFlag(d.country)}` : ""}</span>`;
/** Nom affiché ; `marks` : avatar et drapeau devant (sauf tableau qui leur donne une colonne). */
const driverName = (d, marks = true) =>
  (marks ? driverMarks(d) : "") +
  (d.name
    ? esc(d.name) + (d.homonym ? ` <span class="muted">· ${esc(d.tag)}</span>` : "")
    : `<span class="anon">${esc(t("anon", { tag: d.tag }))}</span>`);

// ── Classement d'un combo : lignes partagées (page du combo, classement ouvert sur place) ──
const CMP_SVG = '<svg class="ico" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>';
const LB_COLS = 12;

/** En-tête du tableau (mêmes colonnes que la page d'un combo). */
const lbHeadHtml = () =>
  `<thead><tr><th class="c">#</th><th class="marks" aria-hidden="true"></th><th>${esc(t("col.driver"))}</th><th class="c cmp-col">${esc(t("col.compare"))}</th><th>${esc(t("col.car"))}</th><th class="perf sep r">${esc(t("col.time"))}</th><th class="perf r">${esc(t("col.gap"))}</th><th class="perf r">S1</th><th class="perf r">S2</th><th class="perf r">S3</th><th class="sep c">${esc(t("col.version"))}</th><th class="r">${esc(t("col.date"))}</th></tr></thead>`;

/**
 * Une ligne du classement. `ctx` : `q` (classe affichée), `me` (repère « c'est moi »),
 * `focus` (pilote de la fiche, teinté en bleu), `bestTime` (temps du 1er), `bestS` (meilleurs secteurs, en violet), `cmpHref(tag)` : lien
 * de comparaison (classement ouvert sur place) — sinon bouton (fenêtre de la page du combo).
 */
function lbRowHtml(r, ctx) {
  const cmp = ctx.cmpHref
    ? `<a class="drv-btn cmp-btn" href="${esc(ctx.cmpHref(r.driver.tag))}" title="${esc(t("cmp.tip"))}" aria-label="${esc(t("cmp.tip"))}">${CMP_SVG}</a>`
    : `<button type="button" class="drv-btn cmp-btn" data-tag="${esc(r.driver.tag)}" title="${esc(t("cmp.tip"))}" aria-label="${esc(t("cmp.tip"))}">${CMP_SVG}</button>`;
  const name = r.driver.name
    ? `<a class="drv-btn" href="/pilote.html?${new URLSearchParams({ tag: r.driver.tag })}" title="${esc(t("profile.open"))}">${driverName(r.driver, false)}</a>`
    : ctx.cmpHref
      ? `<a class="drv-btn" href="${esc(ctx.cmpHref(r.driver.tag))}" title="${esc(t("cmp.tip"))}">${driverName(r.driver, false)}</a>`
      : `<button type="button" class="drv-btn" data-tag="${esc(r.driver.tag)}" title="${esc(t("cmp.tip"))}">${driverName(r.driver, false)}</button>`;
  return `
      <tr class="${ctx.me && r.driver.tag === ctx.me ? "is-me" : ctx.focus && r.driver.tag === ctx.focus ? "is-focus" : ""}" data-rank="${r.rank}">
        <td class="pos c">${r.rank <= 3 ? `<span class="medal m${r.rank}">${r.rank}</span>` : r.rank}</td>
        <td class="marks">${driverMarks(r.driver)}</td>
        <td class="drv">${name}</td>
        <td class="cmp-cell c">${cmp}</td>
        <td><div class="car">${ctx.q.class ? "" : classBadge(r.car_class)}<span class="logo-slot">${carImg(r.car_model)}</span><span>${esc(r.car_model)}</span></div></td>
        <td class="t perf sep r">${fmtTime(r.time)}</td>
        <td class="gap perf r">${r.rank === 1 || ctx.bestTime == null ? "—" : "+" + (r.time - ctx.bestTime).toFixed(3)}</td>
        ${["s1", "s2", "s3"].map((k, i) => `<td class="sec perf r ${r[k] != null && r[k] === ctx.bestS[i] ? "pb" : ""}">${r[k] != null ? r[k].toFixed(3) : "—"}</td>`).join("")}
        <td class="sep c"><span class="ver">${esc(r.game_version)}</span></td>
        <td class="muted r">${esc(fmtDate(r.played_on))}</td>
      </tr>`;
}

/** Réaffiche la ligne d'un combo refermé (masquée tant que son classement est ouvert). */
function restoreRow(tr) {
  tr.classList.remove("row-open", "row-hidden");
}

/**
 * Bandeau en tête d'un classement ouvert sur place : votre position (place, temps, écart au
 * 1er), ou le choix de votre nom si le site ne vous connaît pas ou si le pilote retenu n'a
 * pas de temps ici (son nom est alors rappelé) — et à droite le drapeau, le tracé, la classe, la page complète et la fermeture.
 */
function inlineBannerHtml(q, url, meRow, lead, drivers, knownName) {
  const where = `${flagImg(q.track)}<b>${esc(courseName(q.track, q.course))}</b>${q.class ? classBadge(q.class) : ""}`;
  const acts = `<a class="eye-link" href="${esc(url)}" title="${esc(t("inline.open"))}" aria-label="${esc(t("inline.open"))}">${ICON_EYE}</a>
      <button type="button" class="cgd-close" title="${esc(t("cmp.close"))}" aria-label="${esc(t("cmp.close"))}">×</button>`;
  // Pas de position à montrer : une ligne sobre, circuit à gauche, message ou recherche au milieu.
  if (!meRow) {
    return `<div class="me-card me-empty me-pick cgd-banner"><div class="cgd-side cgd-where">${where}</div><div class="cgd-pick">
        ${mePickHtml(knownName, "cgd-pick-in", "cgd-pick-list")}</div><div class="cgd-side cgd-acts">${acts}</div></div>`;
  }
  const gap = lead && lead.driver.tag !== meRow.driver.tag ? "+" + (meRow.time - lead.time).toFixed(3) : "—";
  return `<div class="me-card cgd-banner">
      <div class="me-rank">${meRow.rank}<small style="font-size:.9rem;color:var(--muted)"> / ${fmtNum(drivers)}</small></div>
      <div class="me-main"><span class="me-k">${esc(t("me.title"))}</span><b>${driverName(meRow.driver)}</b></div>
      <div class="me-main"><span class="me-k">${esc(t("col.time"))}</span><span class="me-time">${fmtTime(meRow.time)}</span></div>
      <div class="me-main"><span class="me-k">${esc(t("col.gap"))}</span><span class="me-time">${gap}</span></div>
      <div class="me-side cgd-side">${where}${acts}</div></div>`;
}

/**
 * Clic sur une ligne de combo (page Classements, fiche pilote) : le classement s'ouvre sur
 * place, comme dans l'app — la ligne cède la place à un bandeau (votre position, ou de quoi
 * vous identifier) puis aux 50 premiers. Croix ou nouveau clic sur un autre combo : refermé ;
 * l'œil « Détail » mène toujours à la page complète.
 */
async function toggleInlineBoard(tr) {
  tr.closest(".lb")?.querySelectorAll("tr.cg-detail").forEach((x) => x.remove());
  tr.closest(".lb")?.querySelectorAll("tr.row-open").forEach(restoreRow);
  const url = tr.dataset.href;
  const p = new URLSearchParams(url.split("?")[1] || "");
  const q = {};
  for (const k of ["track", "course", "class", "version", "car", "session", "mode"]) if (p.get(k)) q[k] = p.get(k);
  const span = tr.children.length;
  const row = document.createElement("tr");
  row.className = "cg-detail";
  row.innerHTML = `<td colspan="${span}"><div class="cg-detail-in"><div class="skeleton sk-line"></div><div class="skeleton sk-line"></div><div class="skeleton sk-line"></div></div></td>`;
  tr.after(row);
  tr.classList.add("row-open", "row-hidden");
  const close = () => {
    row.remove();
    restoreRow(tr);
  };
  const me = getMe();
  const [lb, mine] = await Promise.all([
    api("combos/leaderboard", { ...q, limit: 50, offset: 0 }).catch(() => null),
    me ? api("combos/leaderboard", { ...q, limit: 1, offset: 0, tag: me }).catch(() => null) : null,
  ]);
  const knownName = me && mine && !mine.me ? await meName(me) : "";
  if (!row.isConnected) return;
  const box = row.querySelector(".cg-detail-in");
  if (!lb) {
    box.innerHTML = `<p class="muted">${esc(t("offline"))} <button type="button" class="cgd-close" aria-label="${esc(t("cmp.close"))}">×</button></p>`;
    box.querySelector(".cgd-close").addEventListener("click", close);
    return;
  }
  const rows = lb.rows;
  const lead = rows[0]?.rank === 1 ? rows[0] : null;
  const bestS = [Infinity, Infinity, Infinity];
  for (const r of rows) ["s1", "s2", "s3"].forEach((k, i) => { if (r[k] != null && r[k] < bestS[i]) bestS[i] = r[k]; });
  // Pilote suivi (fiche pilote) : sa ligne est teintée pour le repérer, comme la vôtre.
  const ctx = { q, me, focus: tr.dataset.focus || "", bestTime: lead?.time ?? null, bestS, cmpHref: (tag) => `${url}&${new URLSearchParams({ cmp: tag })}` };
  box.innerHTML = `
    ${inlineBannerHtml(q, url, mine?.me ?? null, lead, lb.drivers, knownName)}
    <div class="lb-scroll"><table class="lb lb-dense">${lbHeadHtml()}<tbody>${rows.map((r) => lbRowHtml(r, ctx)).join("")}</tbody></table></div>
    ${lb.drivers > rows.length ? `<div class="cgd-more"><a class="go-link" href="${esc(url)}">${esc(t("inline.more", { n: fmtNum(lb.drivers) }))}</a></div>` : ""}`;
  box.querySelector(".cgd-close").addEventListener("click", close);
  // Site qui ne vous connaît pas : choix de votre nom dans CE classement, puis ré-ouverture.
  const input = box.querySelector(".cgd-pick-in");
  if (input) {
    bindPick(input, box.querySelector(".cgd-pick-list"), q, (tag) => {
      setMe(tag);
      close();
      toggleInlineBoard(tr);
    });
  }
  box.querySelector(".me-forget")?.addEventListener("click", () => {
    setMe("");
    close();
    toggleInlineBoard(tr);
  });
}

// ── En-tête / pied de page ─────────────────────────────────────────────────
/** Logo Discord (couleur du texte) : lien vers le serveur Discord. */
const DISCORD_SVG = '<svg class="discord-logo" width="20" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.865-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.74 19.74 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.1 14.1 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.1 13.1 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.291a.074.074 0 0 1 .078-.01c3.928 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .079.009c.12.099.246.198.373.292a.077.077 0 0 1-.007.128 12.3 12.3 0 0 1-1.873.891.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.029 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z"/></svg>';
/** Logo YouTube (rectangle rouge, triangle blanc) : lien vers la chaîne de l'app. */
const YT_SVG = '<svg class="yt-logo" width="20" height="14" viewBox="0 0 28 20" aria-hidden="true"><rect width="28" height="20" rx="5" fill="#FF0000"/><path d="M11.2 5.6v8.8l7.6-4.4z" fill="#fff"/></svg>';
const COFFEE_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2v2M14 2v2M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1M6 2v2"/></svg>';

/** « Moi » sur le site : repère public (#xxxx) retenu dans ce navigateur (lien depuis l'app ou « C'est moi »). */
function getMe() {
  const params = new URLSearchParams(location.search);
  const fromUrl = params.get("me");
  if (fromUrl && /^#[0-9a-f]{4}$/.test(fromUrl)) localStorage.setItem("lmu-me", fromUrl);
  if (params.has("me")) {
    // Mémorisé : on le retire de l'adresse, pour ne pas le transmettre en partageant le lien.
    params.delete("me");
    const qs = params.toString();
    history.replaceState(null, "", location.pathname + (qs ? "?" + qs : "") + location.hash);
  }
  return localStorage.getItem("lmu-me") || "";
}
function setMe(tag) {
  if (tag) localStorage.setItem("lmu-me", tag);
  else localStorage.removeItem("lmu-me");
}
/**
 * Nom public du pilote retenu par ce navigateur, "" s'il est inconnu ou anonyme. Le repère a pu
 * arriver par un lien : sans nom à montrer, on demande qui vous êtes plutôt que d'affirmer.
 */
async function meName(tag) {
  const p = await api("drivers/profile", { tag }).catch(() => null);
  return p?.name || "";
}
/**
 * Place du « votre nom » : pilote retenu mais sans temps ici → on le dit, avec « Ce n'est pas
 * moi » ; sinon le champ de recherche et sa liste (identifiants et classes au choix de la page).
 */
const mePickHtml = (name, input, list) => (name
  ? `<p class="me-none"><span>${t("me.noneFor", { name: `<b>${esc(name)}</b>` })}</span> <button type="button" class="me-forget">${esc(t("me.notMe"))}</button></p>`
  : `<input class="search ${input}" id="${input}" placeholder="${esc(t("me.pickPh"))}" aria-label="${esc(t("me.pickPh"))}" autocomplete="off">
        <div class="me-pick-list ${list}" id="${list}"></div>`);

/** Pilotes d'un classement en boutons : rang, nom, temps. */
const pickRows = (found, drivers) => found.map((r) => `<button type="button" data-tag="${esc(r.driver.tag)}"><span class="mono">${r.rank}<small class="muted"> / ${fmtNum(drivers)}</small></span><span>${driverName(r.driver)}</span><span class="mono">${fmtTime(r.time)}</span></button>`).join("");
/**
 * Recherche d'un nom parmi TOUS les pilotes du site : d'abord ceux du classement `q`, puis les
 * autres, signalés « pas de temps ici » (`needTime` : visibles mais pas choisissables).
 */
function bindPick(input, list, q, onPick, { skip = "", needTime = false } = {}) {
  const initial = list.innerHTML;
  let tm = null;
  input.addEventListener("input", () => {
    clearTimeout(tm);
    tm = setTimeout(async () => {
      const v = input.value.trim();
      if (v.length < 2) { list.innerHTML = initial; return; }
      const [lb, every] = await Promise.all([
        api("combos/leaderboard", { ...q, limit: 100, offset: 0, name: v }).catch(() => undefined),
        api("drivers", { q: v }).catch(() => undefined),
      ]);
      if (input.value.trim() !== v) return;
      if (lb === undefined || every === undefined) { list.innerHTML = `<span class="muted">${esc(t("offline"))}</span>`; return; }
      const here = lb?.rows ?? [];
      const ranked = new Set(here.map((r) => r.driver.tag));
      const others = (every?.drivers ?? []).filter((d) => !ranked.has(d.tag) && d.tag !== skip).slice(0, 6);
      list.innerHTML = pickRows(here.filter((r) => r.driver.tag !== skip).slice(0, 6), lb?.drivers ?? 0)
        + others.map((d) => `<button type="button" data-tag="${esc(d.tag)}"${needTime ? " disabled" : ""}><span class="mono">—</span><span>${driverName(d)}</span><span class="muted">${esc(t("me.noTimeHere"))}</span></button>`).join("")
        || `<span class="muted">${esc(t("me.pickNone"))}</span>`;
    }, 250);
  });
  list.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-tag]");
    if (b && !b.disabled) onPick(b.dataset.tag);
  });
}

/** Liens de l'en-tête : la vitrine (ancres de la page d'accueil), les classements, les nouveautés. */
// Icônes du menu : mêmes dessins que le menu de l'app (lucide, trait 1,75).
const NAV_ICON = (body) => `<svg class="nav-ico" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const NAV = [
  ["/#features", "nav.features", NAV_ICON('<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>')],
  ["/classements.html", "nav.community", NAV_ICON('<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>')],
  ["/setups.html", "nav.setups", NAV_ICON('<path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4"/>')],
  ["/livrees.html", "nav.liveries", NAV_ICON('<path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/>')],
  ["/#faq", "nav.faq", NAV_ICON('<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>')],
  ["/changelog.html", "nav.changelog", NAV_ICON('<path d="M15 12h-5M15 8h-5M19 17V5a2 2 0 0 0-2-2H4"/><path d="M8 21h12a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1H11a1 1 0 0 0-1 1v1a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2a1 1 0 0 0 1 1h3"/>')],
];
const BURGER_SVG = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h18M3 12h18M3 18h18"/></svg>';

/**
 * En-tête et pied de page communs à tout le site (vitrine et classements), langue et thème.
 * Les pages de la vitrine traduisent elles-mêmes leur contenu (`js/app.js`, dictionnaire de la
 * vitrine) : ici, seuls les `data-i18n` des pages de classements sont traduits.
 */
function chrome() {
  // Repère transmis par l'app (`?me=`) : mémorisé quelle que soit la page d'arrivée.
  getMe();
  const root = document.documentElement;
  root.lang = LANG;
  const path = location.pathname;
  const onBoards = /\/(classements|combo|pilote)\.html$/.test(path);
  const current = (href) =>
    (href === "/classements.html" && onBoards) || (href === "/changelog.html" && path.endsWith("/changelog.html")) ||
    (href === "/setups.html" && path.endsWith("/setups.html")) || (href === "/livrees.html" && path.endsWith("/livrees.html"));
  const header = document.querySelector("header.site-header");
  const curLang = LANG_LIST.find(([l]) => l === LANG);
  header.innerHTML = `
    <div class="wrap header-inner">
      <a class="brand" href="/" aria-label="LMU Stats Viewer">
        <svg class="brand-wordmark" width="154" height="32" viewBox="21 14 327 68" aria-hidden="true" focusable="false">
          <use class="brand-monogram" href="/assets/lmu-wordmark.svg#monogram"></use>
          <use href="/assets/lmu-wordmark.svg#lettering"></use>
        </svg>
      </a>
      <nav class="nav" id="nav">${NAV.map(([href, k, ico]) => `<a href="${href}"${current(href) ? ' aria-current="page"' : ""}>${ico}${esc(t(k))}</a>`).join("")}</nav>
      <div class="header-actions">
        <div class="dsearch"><input class="search" id="driverSearch" placeholder="${esc(t("search.ph"))}" autocomplete="off"><div class="dsearch-list" id="driverResults" hidden></div></div>
        <button class="icon-btn dsearch-btn" id="searchBtn" aria-label="${esc(t("search.open"))}" aria-expanded="false"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg></button>
        <div class="lang">
          <button type="button" class="lang-btn" id="langBtn" aria-label="Language: ${curLang[2]}" title="${curLang[2]}" aria-expanded="false" aria-controls="langList"><img class="lang-flag" src="/cflags/${curLang[1]}.svg" alt=""><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>
          <div class="lang-list" id="langList" hidden>${LANG_LIST.map(([l, flag, name]) => `<button type="button" lang="${l}" data-lang="${l}"${l === LANG ? ' aria-current="true"' : ""}><img class="lang-flag" src="/cflags/${flag}.svg" alt="" loading="lazy">${name}</button>`).join("")}</div>
        </div>
        <button class="icon-btn" id="themeBtn" aria-label="Thème">
          <svg class="i-sun" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>
          <svg class="i-moon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>
        </button>
        <a class="btn btn-primary btn-sm dl-btn" data-dl="entete" href="https://github.com/cparfait/lmustatsviewer/releases/latest">${esc(t("nav.download"))}</a>
        <button class="icon-btn burger" id="burger" aria-label="Menu" aria-expanded="false" aria-controls="nav">${BURGER_SVG}</button>
      </div>
    </div>`;
  header.querySelector("#themeBtn").addEventListener("click", () => {
    const next = root.dataset.theme === "light" ? "dark" : "light";
    // Même famille de thème, en clair ou en sombre (familles de l'app : `THEME_FAMILIES`).
    const pair = [["lmu-light", "lmu-dark"], ["light", "dark"], ["light-contrast", "contrast"], ["ivory", "graphite"]]
      .find((p) => p.includes(root.dataset.appTheme)) ?? ["lmu-light", "lmu-dark"];
    const theme = pair[next === "light" ? 0 : 1];
    root.dataset.theme = next;
    root.dataset.appTheme = theme;
    try {
      // Venu de l'app : le temps de l'onglet. Sinon : choix retenu par le site.
      if (sessionStorage.getItem("lmu-app-theme")) sessionStorage.setItem("lmu-app-theme", theme);
      else localStorage.setItem("lmu-theme", next);
    } catch { /* stockage indisponible */ }
    // La vitrine change ses captures d'écran (variantes claire et sombre).
    document.dispatchEvent(new CustomEvent("lmu:theme", { detail: next }));
  });
  // Menu des petits écrans : la navigation s'ouvre sous l'en-tête.
  const nav = header.querySelector("#nav");
  const burger = header.querySelector("#burger");
  const closeNav = () => {
    nav.classList.remove("open");
    burger.setAttribute("aria-expanded", "false");
  };
  burger.addEventListener("click", () => burger.setAttribute("aria-expanded", String(nav.classList.toggle("open"))));
  nav.addEventListener("click", (e) => { if (e.target.closest("a")) closeNav(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeNav(); });
  // Recherche de pilote (les anonymes ne sont jamais trouvables).
  const input = header.querySelector("#driverSearch");
  const list = header.querySelector("#driverResults");
  // Mobile : la recherche s'ouvre sous l'en-tête depuis la loupe.
  const searchBtn = header.querySelector("#searchBtn");
  searchBtn.addEventListener("click", () => {
    const open = header.classList.toggle("search-open");
    searchBtn.setAttribute("aria-expanded", String(open));
    if (open) input.focus();
  });
  let timer = null;
  input.addEventListener("input", () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 2) { list.hidden = true; return; }
    timer = setTimeout(async () => {
      const res = await api("drivers", { q }).catch(() => null);
      const drivers = res?.drivers ?? [];
      list.innerHTML = drivers.length
        ? drivers.map((d) => `<a href="/pilote.html?tag=${encodeURIComponent(d.tag)}"><b>${driverMarks(d)}${esc(d.name)}</b>${d.homonym ? ` <span class="muted">${esc(d.tag)}</span>` : ""}<span class="muted">${esc(t("search.combos", { n: d.combos }))}</span></a>`).join("")
        : `<span class="muted">${esc(t("search.none"))}</span>`;
      list.hidden = false;
    }, 250);
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#nav, #burger")) closeNav();
    if (e.target.closest(".dsearch, #searchBtn")) return;
    list.hidden = true;
    header.classList.remove("search-open");
    searchBtn.setAttribute("aria-expanded", "false");
  });
  const langBtn = header.querySelector("#langBtn");
  const langList = header.querySelector("#langList");
  const openLang = (open) => { langList.hidden = !open; langBtn.setAttribute("aria-expanded", String(open)); };
  langBtn.addEventListener("click", () => openLang(langList.hidden));
  document.addEventListener("click", (e) => { if (!e.target.closest(".lang")) openLang(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !langList.hidden) { openLang(false); langBtn.focus(); } });
  langList.addEventListener("click", (e) => {
    const l = e.target.closest("[data-lang]")?.dataset.lang;
    if (!l) return;
    try { localStorage.setItem("lmu-lang-choice", l); sessionStorage.removeItem("lmu-link-lang"); } catch { /* stockage indisponible : l'adresse suffit */ }
    // `?lang=` d'un lien direct passe avant le choix mémorisé : il suit la langue choisie.
    const url = new URL(location.href);
    if (url.searchParams.has("lang")) { url.searchParams.set("lang", l); history.replaceState(null, "", url); }
    location.reload();
  });
  document.querySelector("footer.site-footer").innerHTML = `
    <div class="wrap footer-inner">
      <div class="footer-about">
        <div class="footer-brand"><button type="button" class="dev-note-btn" aria-expanded="false" title="${esc(t("footer.soloTip"))}" aria-label="${esc(t("footer.soloTip"))}"><img src="/assets/icon-32.png?v=1" width="24" height="24" alt=""></button><div><strong>LMU Stats Viewer</strong><span>${esc(t("footer.tagline"))}</span></div></div>
      </div>
      <nav class="footer-links">
        <a href="/changelog.html">${esc(t("nav.changelog"))}</a>
        <a href="/classements.html">${esc(t("nav.community"))}</a>
        <a href="/setups.html">${esc(t("nav.setups"))}</a>
        <a href="/livrees.html">${esc(t("nav.liveries"))}</a>
        <a class="discord-link" href="https://discord.gg/G9ng9GdvSU">${DISCORD_SVG}<span>Discord</span></a>
        <a class="yt-link" href="https://www.youtube.com/@LMUSTATSVIEWER" target="_blank" rel="noopener noreferrer">${YT_SVG}<span>YouTube</span></a>
        <a class="btn btn-sm btn-coffee" href="https://buymeacoffee.com/cristof" target="_blank" rel="noopener noreferrer">${COFFEE_SVG}<span>${esc(t("coffee"))}</span></a>
      </nav>
    </div>
    <div class="wrap footer-legal">
      <p>${esc(t("footer.legal"))}</p>
      <p>${esc(t("footer.noCookie"))}</p>
    </div>`;
  // Pages de la vitrine : leur script les traduit avec le dictionnaire de la vitrine.
  if (!window.VITRINE_I18N) {
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      // `data-i18n-attr` : la traduction va dans un attribut (balises <meta> du <head>).
      if (el.dataset.i18nAttr) el.setAttribute(el.dataset.i18nAttr, t(el.dataset.i18n));
      else el.textContent = t(el.dataset.i18n);
    });
  }
  document.querySelectorAll(".dev-note-btn").forEach((b) => b.addEventListener("click", () => toggleDevNote(b)));
  watchMaintenance();
  document.querySelectorAll("[data-i18n-ph]").forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
  document.querySelectorAll("[data-i18n-title]").forEach((el) => { el.title = t(el.dataset.i18nTitle); });
  document.querySelectorAll("[data-i18n-aria]").forEach((el) => { el.setAttribute("aria-label", t(el.dataset.i18nAria)); });
  // Bouton « i » : ouvre / ferme son menu d'explications (Échap ou clic dehors pour fermer).
  document.querySelectorAll(".info-btn[aria-controls]").forEach((btn) => {
    const pop = document.getElementById(btn.getAttribute("aria-controls"));
    if (!pop) return;
    const set = (open) => {
      pop.hidden = !open;
      btn.setAttribute("aria-expanded", String(open));
      if (open) {
        const r = btn.getBoundingClientRect();
        pop.style.top = `${r.bottom + 8}px`;
        pop.style.left = `${Math.max(8, Math.min(r.right - pop.offsetWidth, window.innerWidth - pop.offsetWidth - 8))}px`;
      }
    };
    btn.addEventListener("click", () => set(pop.hidden));
    document.addEventListener("mousedown", (e) => { if (!pop.hidden && !pop.contains(e.target) && !btn.contains(e.target)) set(false); }, true);
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !pop.hidden) { set(false); btn.focus(); } });
    window.addEventListener("scroll", () => { if (!pop.hidden) set(true); }, true);
    window.addEventListener("resize", () => { if (!pop.hidden) set(true); });
  });
}

/**
 * Le mot du développeur (« un passionné, seul… ») s’ouvre dans une bulle
 * au clic sur le personnage du pied de page.
 */
let devNoteOpen = null;
function toggleDevNote(btn) {
  if (devNoteOpen) {
    const same = devNoteOpen.btn === btn;
    devNoteOpen.close();
    if (same) return;
  }
  const note = document.createElement("div");
  note.className = "dev-note";
  note.setAttribute("role", "dialog");
  note.setAttribute("aria-label", t("footer.soloTip"));
  note.innerHTML = `<p>${esc(t("footer.solo"))}</p><a href="https://discord.gg/G9ng9GdvSU" target="_blank" rel="noopener noreferrer">${esc(t("footer.issues"))} ›</a>`;
  document.body.appendChild(note);
  // Sous le personnage (ou au-dessus s'il est en bas de l'écran), ramenée dans l'écran.
  const place = () => {
    const r = btn.getBoundingClientRect();
    const below = r.bottom + note.offsetHeight + 12 < window.innerHeight;
    note.style.top = `${below ? r.bottom + 10 : r.top - note.offsetHeight - 10}px`;
    note.style.left = `${Math.max(8, Math.min(r.left - 6, window.innerWidth - note.offsetWidth - 8))}px`;
    note.classList.toggle("is-above", !below);
  };
  place();
  btn.setAttribute("aria-expanded", "true");
  const onOutside = (e) => { if (!note.contains(e.target) && !btn.contains(e.target)) close(); };
  const onKey = (e) => { if (e.key === "Escape") { close(); btn.focus(); } };
  const close = () => {
    note.remove();
    btn.setAttribute("aria-expanded", "false");
    document.removeEventListener("mousedown", onOutside, true);
    document.removeEventListener("keydown", onKey);
    window.removeEventListener("scroll", place, true);
    window.removeEventListener("resize", place);
    devNoteOpen = null;
  };
  document.addEventListener("mousedown", onOutside, true);
  document.addEventListener("keydown", onKey);
  window.addEventListener("scroll", place, true);
  window.addEventListener("resize", place);
  devNoteOpen = { btn, close };
}

// ── Barre de filtres (même présentation que l'app : icône + libellé + liste) ──
const FILTER_ICONS = {
  track: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><path d="M4 22v-7"/>',
  course: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
  class: '<path d="M12.6 2.6 21.4 11.4a2 2 0 0 1 0 2.8l-7.2 7.2a2 2 0 0 1-2.8 0L2.6 12.6A2 2 0 0 1 2 11.2V4a2 2 0 0 1 2-2h7.2a2 2 0 0 1 1.4.6Z"/><circle cx="7.5" cy="7.5" r="1"/>',
  car: '<path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9L18 10l-2.7-3.4A2 2 0 0 0 13.7 6H6.3a2 2 0 0 0-1.7.9L2.3 10.2A2 2 0 0 0 2 11.3V16c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/>',
  session: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M10 2h4"/>',
  mode: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20"/>',
  version: '<path d="m7.5 4.3 9 5.2M21 8 12 3 3 8v8l9 5 9-5Z"/><path d="M3.3 7 12 12l8.7-5M12 22V12"/>',
};

/** defs : [{ key, label, value, options: [[valeur, libellé], …] }] → HTML de la barre. */
function filterBar(defs, after = "") {
  return `<div class="fbar">${defs
    .map((d) => d.multi ? multiFilter(d) : `
    <div class="fsel">
      <span class="fsel-k"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${FILTER_ICONS[d.key] || ""}</svg>${esc(d.label)}</span>
      <select data-key="${esc(d.key)}">${d.options
        .map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(d.value) ? "selected" : ""}>${esc(l)}</option>`)
        .join("")}</select>
    </div>`,
    )
    .join("")}${after}</div>`;
}
/** Filtre à choix multiple : `d.multi = { all: [valeur, libellé], items: [[valeur, libellé]], selected: [...] | "all" }`. */
function multiFilter(d) {
  const m = d.multi;
  const isAll = m.selected === "all" || (Array.isArray(m.selected) && m.items.length > 0 && m.items.every(([v]) => m.selected.includes(v)));
  const label = isAll ? m.all[1] : m.items.filter(([v]) => m.selected.includes(v)).map(([, l, short]) => short ?? l).join(" + ") || m.empty || m.all[1];
  return `
    <div class="fsel fmulti${isAll ? "" : " is-set"}" data-key="${esc(d.key)}">
      <span class="fsel-k"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${FILTER_ICONS[d.key] || ""}</svg>${esc(d.label)}</span>
      <button type="button" class="fmulti-btn">${esc(label)}</button>
      <div class="fmulti-list" hidden>
        <label><input type="checkbox" value="__all" ${isAll ? "checked" : ""}> <b>${esc(m.all[1])}</b></label>
        ${m.items.map(([v, l]) => `<label><input type="checkbox" value="${esc(v)}" ${isAll || m.selected.includes(v) ? "checked" : ""}> ${esc(l)}</label>`).join("")}
      </div>
    </div>`;
}
/**
 * Mobile : la barre de filtres se replie derrière un bouton « Filtres » qui rappelle les
 * choix en cours (les listes « Tous / Toutes » n'y figurent pas). Sans effet sur ordinateur.
 */
function foldFilterBar(root) {
  const bar = root.querySelector(".fbar");
  if (!bar) return;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "ftoggle";
  btn.setAttribute("aria-expanded", "false");
  btn.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 5h18M6 12h12M10 19h4"/></svg><b>${esc(t("f.toggle"))}</b><span class="ftoggle-sum"></span><svg class="ftoggle-chev" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`;
  bar.before(btn);
  const summary = () => {
    const parts = [];
    bar.querySelectorAll(".fsel select").forEach((sel) => {
      if (sel.value === "" || sel.value === "all") return;
      parts.push(sel.selectedOptions[0]?.textContent ?? "");
    });
    bar.querySelectorAll(".fmulti").forEach((box) => {
      const all = box.querySelector(".fmulti-list input[value=__all]");
      if (!all?.checked) parts.push(box.querySelector(".fmulti-btn").textContent);
    });
    btn.querySelector(".ftoggle-sum").textContent = [...new Set(parts.filter(Boolean))].join(" · ");
  };
  summary();
  bar.addEventListener("change", summary);
  btn.addEventListener("click", () => btn.setAttribute("aria-expanded", String(root.classList.toggle("is-open"))));
}
/**
 * Menus des filtres aux couleurs du site : la liste déroulante native (grise, système) est
 * remplacée par un menu du site — fond, bordure, orange de la sélection, coche, recherche
 * dans les listes longues, clavier (↑ ↓ Entrée Échap, lettres). Le `<select>` reste en
 * coulisse : il porte la valeur et émet `change` comme avant (filtres, résumé mobile).
 */
const FDROP_CHECK = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
const FDROP_CLOSE = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';
const FDROP_CHEV = '<svg class="fdrop-chev" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
let fdropOpen = null; // menu ouvert : { list, btn, close }

function enhanceSelect(sel) {
  const box = sel.closest(".fsel");
  sel.classList.add("fsel-native");
  sel.tabIndex = -1;
  sel.setAttribute("aria-hidden", "true");
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "fdrop-btn";
  btn.setAttribute("aria-haspopup", "listbox");
  btn.setAttribute("aria-expanded", "false");
  const label = box.querySelector(".fsel-k")?.textContent.trim() || sel.getAttribute("aria-label") || "";
  btn.setAttribute("aria-label", label);
  // Repère visuel devant chaque choix : drapeau (circuit, tracé), logo (voiture), pastille de
  // couleur (classe). « Tous / Toutes » : rien.
  const key = sel.dataset.key;
  const deco = (v) => {
    if (!v || v === "all") return "";
    if (key === "track") return flagImg(v);
    if (key === "course") return flagImg(v) || flagImg(box.closest(".fbar")?.querySelector('select[data-key="track"]')?.value || "");
    if (key === "car") return `<span class="fdrop-logo">${carImg(v)}</span>`;
    if (key === "class") return `<i class="cls-dot dot-${classKey(v)}"></i>`;
    return "";
  };
  const dflt = [...sel.options].find((o) => o.value === "" || o.value === "all")?.value;
  const paint = () => {
    btn.innerHTML = `<span class="fdrop-val">${deco(sel.value)}<span>${esc(sel.selectedOptions[0]?.textContent ?? "")}</span></span>${FDROP_CHEV}`;
    const set = dflt !== undefined && sel.value !== dflt;
    box.classList.toggle("is-set", set);
  };
  sel.after(btn);
  paint();
  sel.addEventListener("change", paint);

  const pick = (v) => {
    if (sel.value !== v) {
      sel.value = v;
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    }
    fdropOpen?.close(true);
  };

  const open = () => {
    if (fdropOpen) fdropOpen.close(false);
    const opts = [...sel.options];
    const list = document.createElement("div");
    list.className = "fdrop-list";
    list.setAttribute("role", "listbox");
    list.setAttribute("aria-label", label);
    const search = opts.length > 10;
    list.innerHTML = `${search ? `<input class="fdrop-search" type="search" placeholder="${esc(t("f.search"))}" aria-label="${esc(t("f.search"))}">` : ""}
      <div class="fdrop-opts">${opts.map((o) => `<button type="button" role="option" class="fdrop-opt${o.selected ? " is-on" : ""}" aria-selected="${o.selected}" data-v="${esc(o.value)}"><span class="fdrop-lbl">${deco(o.value)}<span>${esc(o.textContent)}</span>${key === "track" || key === "course" ? modBadge(o.value) : ""}</span>${o.selected ? FDROP_CHECK : ""}</button>`).join("")}</div>`;
    document.body.appendChild(list);
    // Sous le filtre, aligné à gauche ; ramené dans l'écran s'il déborde. Recalculé au
    // défilement (clavier du téléphone qui apparaît, page qu'on fait glisser).
    const place = () => {
      const r = box.getBoundingClientRect();
      list.style.minWidth = `${Math.max(r.width, 200)}px`;
      list.style.top = `${r.bottom + 6}px`;
      const left = Math.min(r.left, window.innerWidth - list.offsetWidth - 8);
      list.style.left = `${Math.max(8, left)}px`;
      list.style.maxHeight = `${Math.max(180, window.innerHeight - r.bottom - 20)}px`;
    };
    place();
    btn.setAttribute("aria-expanded", "true");
    box.classList.add("is-open");
    const items = () => [...list.querySelectorAll(".fdrop-opt:not([hidden])")];
    const close = (refocus) => {
      list.remove();
      btn.setAttribute("aria-expanded", "false");
      box.classList.remove("is-open");
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
      document.removeEventListener("mousedown", onOutside, true);
      fdropOpen = null;
      if (refocus) btn.focus();
    };
    const onScroll = (e) => { if (e.type === "resize" || !list.contains(e.target)) place(); };
    const onOutside = (e) => { if (!list.contains(e.target) && !btn.contains(e.target)) close(false); };
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    document.addEventListener("mousedown", onOutside, true);
    fdropOpen = { list, btn, close };
    list.addEventListener("click", (e) => {
      const o = e.target.closest(".fdrop-opt");
      if (o) pick(o.dataset.v);
    });
    list.addEventListener("keydown", (e) => {
      const all = items();
      const i = all.indexOf(document.activeElement);
      if (e.key === "ArrowDown") { e.preventDefault(); (all[i + 1] ?? all[0])?.focus(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); (i <= 0 ? list.querySelector(".fdrop-search") ?? all[all.length - 1] : all[i - 1])?.focus(); }
      else if (e.key === "Escape") { e.preventDefault(); close(true); }
      else if (e.key === "Tab") close(false);
      else if (e.key === "Enter" && document.activeElement?.classList.contains("fdrop-search")) { e.preventDefault(); all[0] && pick(all[0].dataset.v); }
      else if (!search && e.key.length === 1) {
        // Saut à la première option qui commence par la lettre tapée.
        const k = e.key.toLowerCase();
        all.find((o) => o.textContent.trim().toLowerCase().startsWith(k))?.focus();
      }
    });
    const input = list.querySelector(".fdrop-search");
    if (input) {
      input.addEventListener("input", () => {
        const q = input.value.trim().toLowerCase();
        list.querySelectorAll(".fdrop-opt").forEach((o) => { o.hidden = !!q && !o.textContent.toLowerCase().includes(q); });
      });
      input.focus();
    } else {
      (list.querySelector(".fdrop-opt.is-on") ?? list.querySelector(".fdrop-opt"))?.focus();
    }
    list.querySelector(".fdrop-opt.is-on")?.scrollIntoView({ block: "nearest" });
  };

  btn.addEventListener("click", () => (fdropOpen?.btn === btn ? fdropOpen.close(true) : open()));
  btn.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); open(); }
  });
  // Clic sur l'intitulé du filtre (« CLASSE ») : ouvre aussi le menu.
  box.querySelector(".fsel-k")?.addEventListener("click", (e) => { e.preventDefault(); open(); });
}

function bindFilterBar(root, onChange) {
  root.querySelectorAll(".fsel select").forEach(enhanceSelect);
  foldFilterBar(root);
  root.querySelectorAll(".fsel select").forEach((sel) => sel.addEventListener("change", () => onChange(sel.dataset.key, sel.value)));
  root.querySelectorAll(".fmulti").forEach((box) => {
    const list = box.querySelector(".fmulti-list");
    box.querySelector(".fmulti-btn").addEventListener("click", () => { list.hidden = !list.hidden; });
    document.addEventListener("click", (e) => { if (!box.contains(e.target)) list.hidden = true; });
    list.addEventListener("change", (e) => {
      const boxes = [...list.querySelectorAll("input:not([value=__all])")];
      if (e.target.value === "__all") boxes.forEach((b) => { b.checked = e.target.checked; });
      const on = boxes.filter((b) => b.checked).map((b) => b.value);
      // Même repère orange que les listes simples tant que le filtre n'est pas sur « Toutes ».
      box.classList.toggle("is-set", on.length !== boxes.length);
      onChange(box.dataset.key, on.length === boxes.length ? "all" : on);
    });
  });
}

/** « Top X % » (moitié haute, vert) ou « Derniers X % » (moitié basse, orange). */
const enSuffix = (n) => (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th");
function standing(topPct, rank, n) {
  if (rank === 1) return { label: t("calc.first"), cls: "st-top" };
  // Moins de 20 pilotes : place en clair, un pourcentage n'a pas de sens (dernier sur 4 = « Derniers 25 % »).
  if (rank && n && n < 20) {
    if (rank === n) return { label: t("calc.last"), cls: "st-bottom" };
    return { label: t("calc.nth", { n: rank, sfx: enSuffix(rank) }), cls: rank <= n / 2 ? "st-top" : "st-bottom" };
  }
  if (topPct <= 50) return { label: t("calc.top", { pct: topPct }), cls: "st-top" };
  const bottom = rank && n ? Math.max(1, Math.ceil(((n - rank + 1) / n) * 100)) : Math.max(1, 101 - topPct);
  return { label: t("calc.bottom", { pct: bottom }), cls: "st-bottom" };
}

/**
 * Bandeau « mise à jour en cours » : état lu sur /api/v1/status au chargement puis
 * toutes les 30 s. Pendant le redémarrage de l'API (quelques secondes), la requête
 * échoue : le bandeau déjà affiché reste en place.
 */
function watchMaintenance() {
  const bar = document.createElement("div");
  bar.className = "maint";
  bar.setAttribute("role", "status");
  bar.hidden = true;
  bar.innerHTML = `<span class="maint-dot"></span><b>${esc(t("maint.title"))}</b><span>${esc(t("maint.text"))}</span>`;
  document.querySelector("header.site-header").prepend(bar);
  const check = async () => {
    try {
      const res = await fetch("/api/v1/status", { cache: "no-store" });
      if (!res.ok) return;
      const s = await res.json();
      bar.hidden = !s.maintenance;
      if (s.maintenance?.message) bar.querySelector("span:last-child").textContent = s.maintenance.message;
    } catch {
      /* API en redémarrage : on garde l'état affiché */
    }
  };
  check();
  setInterval(check, 30_000);
}

/** « 1 pilote » / « 12 pilotes » (libellé seul, sans le nombre). */
/**
 * Lignes d'une carte circuit regroupées par TRACÉ (Bahreïn : Grand Prix, Outer, Paddock…) :
 * tracé principal (même nom que le circuit) d'abord, puis les plus roulés. `withHeaders` :
 * un sous-titre par tracé s'il y en a plusieurs, ou si l'unique tracé porte un autre nom.
 */
function groupByCourse(list, track, weight = (c) => c.drivers ?? 0) {
  const m = new Map();
  for (const c of list) {
    const k = courseName(c.track, c.track_course);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(c);
  }
  const groups = [...m.entries()]
    .map(([course, rows]) => ({ course, rows, w: rows.reduce((s, c) => s + weight(c), 0) }))
    .sort((a, b) => (b.course === track) - (a.course === track) || b.w - a.w || a.course.localeCompare(b.course));
  const withHeaders = groups.length > 1 || (groups[0] && groups[0].course !== track);
  return { groups, withHeaders };
}
const courseHeader = (course, cols) => `<tr class="cg-sub"><td colspan="${cols}"><span>${esc(course)}</span></td></tr>`;

const driversWord = (n) => t(n === 1 ? "driver1" : "drivers");
