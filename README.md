# Freebox Playstore

Application **Fire TV** (Fire OS) qui affiche le contenu d'un **lien de partage Freebox** comme une vidéothèque : jaquettes, résumés, thèmes, rangées à parcourir à la télécommande et recherche. Les films, séries et musiques sont lus sur la télé, les photos et les PDF affichés.

> **État.** L'interface est essayée dans un navigateur sur un faux partage, et la lecture de la page suit la mise en page des partages Freebox OS. L'application n'a pas encore été essayée sur un vrai téléviseur.

## Se connecter à un partage

Le partage se crée dans Freebox OS (clic droit sur un dossier → lien de partage), avec l'accès à distance activé. Le lien obtenu contient tout ce que demande l'application :

```
https://mafreebox.freeboxos.fr:12345/share/AbCd1234EfGh5678/
        └─ Freebox ─┘          └port┘      └──── Partage ───┘
```

| Champ | Exemple | Remarque |
|---|---|---|
| Freebox | `mafreebox` | un autre domaine s'écrit en entier (`exemple.fbxos.fr`) |
| Partage | `AbCd1234EfGh5678` | on peut aussi y mettre le lien complet |
| Port | `12345` | propre à chaque Freebox ; vide = 443 |
| Clé TMDB | | facultative, voir plus bas |

Le lien de partage donne accès à vos fichiers à qui le connaît : ne le publiez pas, et ne l'ajoutez pas à ce dépôt.

## Ce que montre l'application

- **Films**, **Séries** (épisodes regroupés), **Vidéos** personnelles, **Musique** (un album par dossier), **Photos** (avec diaporama), **Documents** PDF ;
- des rangées **Reprendre la lecture**, **Ajouts récents**, puis une par thème et par **saga** (dossier nommé « … Saga », « … Trilogy », « … Collection », « … Intégrale ») ;
- une seule fiche quand un film existe en **plusieurs versions** (même titre, même année) : on choisit la version dans la fiche, celle qui convient à la télé étant proposée d'abord (voir plus bas) ;
- une **recherche** par titre, genre, année ou dossier, sans se soucier des accents.

Les titres, années, saisons et épisodes sont tirés des noms de fichiers et de dossiers, y compris les noms techniques (`Titre.2023.MULTi.1080p.WEB.H265`).

### Jaquettes, résumés et thèmes

Dans cet ordre :

1. **les fichiers posés à côté du film** dans le partage : `Film.jpg` ou `poster.jpg` (jaquette), `fanart.jpg` (fond), `Film.nfo` au format Kodi (titre, résumé, genres) ;
2. **The Movie Database (TMDB)**, en français, pour les films et les séries, si vous saisissez une clé. Elle est gratuite : créez un compte sur [themoviedb.org](https://www.themoviedb.org/), puis *Paramètres → API*. La « clé d'API » et le « jeton d'accès en lecture » conviennent tous deux. Les titres des films sont alors envoyés à TMDB ;
3. à défaut, une affiche composée avec le titre, et le nom du dossier comme thème.

## Adaptation à la télé

Au lancement, l'application demande à l'appareil la définition de la télé, ses formats HDR et ce qu'il sait décoder (H.264, HEVC, AV1). Le résultat se lit dans **Réglages**.

- **Versions d'un film** : sur une télé 4K la version 4K est proposée d'abord, sur une télé 1080p la version 1080p ; le HDR est préféré seulement si la télé l'affiche.
- **Avertissement** dans la fiche si l'appareil ne sait pas décoder le fichier (4K ou AV1 sur un modèle qui ne les gère pas).
- **Film en 4K** : le lecteur demande à la télé de passer en 4K (l'écran peut clignoter un instant). Pas sur Fire OS 5.
- **Interface** : même mise en page en 720p, 1080p ou 4K, agrandie à la taille de l'écran.

La définition est lue dans le nom du fichier (`2160p`, `4K`, `1080p`, `x265`, `HDR`…).

## Commandes

| Écran | Télécommande |
|---|---|
| Partout | flèches, **OK**, **Retour** |
| Photos | ← → : photo précédente ou suivante ; OK ou Lecture : diaporama |
| Film, musique | commandes du lecteur : pause, avance, retour, pistes audio et sous-titres |
| PDF | ↑ ↓ : défiler ; ← → : changer de page ; OK : page entière |

## Récupérer l'APK

GitHub le compile à chaque envoi de code : onglet **Actions** → dernière exécution **APK Fire TV** (coche verte) → rubrique **Artifacts** → `freebox-playstore-apk` (un `.zip` à décompresser).

Pour un lien de téléchargement direct, posez une étiquette de version ; le workflow publie alors une Release :

```bash
git tag -a v1.0.0 -m "Freebox Playstore 1.0.0"
git push origin v1.0.0
```

## Installer sur la télé

1. *Paramètres → Ma Fire TV → À propos*, appuyer sept fois sur OK sur le nom de l'appareil, puis dans *Options pour les développeurs* activer **Débogage ADB** et **Applications de sources inconnues**.
2. Depuis un ordinateur :

   ```bash
   adb connect 192.168.1.50:5555      # l'adresse IP de la télé
   adb install -r freebox-playstore.apk
   ```

   Ou, sur la télé, avec l'application *Downloader* (adresse de la Release).

Les appareils sous **Vega OS** n'exécutent pas les APK : il faut une Fire TV sous Fire OS.

## Si rien ne s'affiche

- *Connexion impossible* : vérifiez le nom, le port, le code du partage, et que le lien s'ouvre depuis un autre appareil.
- *Rien à afficher*, avec un extrait de la page reçue : la page de votre Freebox n'est pas celle qu'attend l'application. Une photo de cet écran, ou le code source de la page de partage (Ctrl+U dans un navigateur), permet d'adapter `web/js/freebox.js`.
- Un film ne se lit pas : la télé ne sait pas décoder son format (certains sons DTS, anciens codecs). L'application propose de l'ouvrir avec une autre application, VLC par exemple.

Limite connue : des sous-titres `.srt` qui ne sont pas en UTF-8 affichent mal les accents.

## Développer

| Dossier | Contenu |
|---|---|
| `web/` | l'interface (HTML, CSS, JavaScript sans dépendance) |
| `android/` | l'application : WebView, lecteur vidéo (Media3), lecteur PDF |
| `tests/` | essais des fonctions, faux partage, parcours dans un navigateur |

```bash
node --test tests/unit.test.js     # noms de fichiers, adresses, classement
node tests/mock-server.js          # faux partage sur http://localhost:8123/ (localhost, DEMO, 8123)
node tests/e2e.js                  # parcours complet (demande Playwright)
cd android && ./gradlew assembleDebug   # demande un JDK 17 et le SDK Android
```

`node tools/make-icons.js` redessine l'icône et la bannière. La clé `android/debug.keystore` est une clé d'essai publique (mot de passe `android`) : elle suffit pour installer chez soi, pas pour publier sur un magasin d'applications.

Les fiches de films viennent de The Movie Database. Ce produit utilise l'API TMDB mais n'est ni approuvé ni certifié par TMDB.
