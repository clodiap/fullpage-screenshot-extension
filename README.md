# 📸 FullPage Screenshot — Extension Brave / Chrome

Conçue spécifiquement pour les **pages longues** : pages Kickstarter, articles, portfolios, fils de réseaux sociaux, documentations… L'extension fait défiler automatiquement la page entière et assemble toutes les captures en un seul fichier image, sans limite de hauteur.

Le fichier est sauvegardé automatiquement avec un nom structuré :

```
nom-du-site_AAAAMMJJ_HHMMSS.png
```

![Popup screenshot](screenshot.png)

---

## 🚀 Installation (mode développeur)

### 1. Décompresser l'archive
Extrayez le dossier `screenshot-extension` où vous voulez sur votre ordinateur.

### 2. Ouvrir le gestionnaire d'extensions
- **Brave** : `brave://extensions`
- **Chrome** : `chrome://extensions`

### 3. Activer le mode développeur
Activez le toggle **"Mode développeur"** en haut à droite.

### 4. Charger l'extension
Cliquez sur **"Charger l'extension non empaquetée"** et sélectionnez le dossier `screenshot-extension`.

### 5. Épingler l'extension (optionnel)
Cliquez sur l'icône puzzle 🧩 dans la barre d'outils → épinglez **FullPage Screenshot**.

---

## 🎯 Utilisation

1. Naviguez vers la page à capturer
2. Cliquez sur l'icône de l'extension
3. Choisissez le **format** (PNG / JPEG / WEBP)
4. Ajustez la **qualité** (pour JPEG/WEBP)
5. Cliquez sur **CAPTURER LA PAGE**
6. L'extension fait défiler et capture automatiquement — ne touchez pas à la page pendant la capture
7. Le fichier est téléchargé dans votre dossier de téléchargements

> **Conseil :** pour les pages très longues (Kickstarter, articles, documentations), préférez **JPEG à 90%** ou **WEBP à 85%** — le fichier PNG peut peser plusieurs dizaines de Mo.

---

## ⚙️ Fonctionnement technique

La capture se déroule en quatre phases visibles dans la barre de progression :

**1. Mesure de la page**
L'extension fait d'abord défiler la page entière du haut vers le bas pour déclencher le chargement des images en lazy-load et obtenir la hauteur réelle finale (qui peut augmenter au fil du défilement sur des sites comme Kickstarter).

**2. Capture tuile par tuile**
La page est découpée en tuiles correspondant à la taille du viewport. Pour chaque tuile :
- scroll vers la position cible (sans bloquer le scroll via `overflow:hidden`)
- attente du rendu et du lazy-load
- masquage temporaire des éléments `fixed`/`sticky` (barres de navigation, bannières cookies…)
- capture via `captureVisibleTab`
- réaffichage immédiat des éléments masqués

La position réelle après scroll est vérifiée pour un assemblage pixel-perfect, même quand le navigateur borne le scroll en bas de page.

**3. Assemblage**
Les tuiles sont assemblées dans un `OffscreenCanvas` dans le Service Worker. Contrairement au thread principal du navigateur (limité à 16 384 px de hauteur), l'`OffscreenCanvas` dans un SW n'a pas cette contrainte — il peut assembler des pages de 50 000 px et plus sans troncature.

**4. Encodage et téléchargement**
Le canvas est converti au format choisi via `convertToBlob()` et téléchargé directement.

---

## 📁 Structure des fichiers

```
screenshot-extension/
├── manifest.json      — Configuration MV3
├── popup.html         — Interface utilisateur
├── popup.css          — Styles de l'interface
├── popup.js           — Logique de l'interface et progression
├── capture.js         — Guard d'initialisation (content script)
├── background.js      — Service Worker : orchestration complète de la capture
└── icons/
    ├── icon16.png
    ├── icon32.png
    ├── icon48.png
    └── icon128.png
```

---

## 🔒 Permissions requises

| Permission | Raison |
|---|---|
| `activeTab` | Accéder à l'onglet actif |
| `scripting` | Injecter des scripts et lire les dimensions de la page |
| `downloads` | Sauvegarder le fichier |
| `tabs` | Capturer la zone visible via `captureVisibleTab` |

---

## ⚠️ Limitations connues

- Les **animations** (GIF, CSS, vidéos) sont figées au moment de chaque capture.
- Sur les pages avec un **scroll infini** (fil Twitter/X, Instagram…), l'extension capture jusqu'au contenu déjà chargé au moment du lancement.
- Les pages derrière une **authentification stricte** peuvent parfois bloquer `captureVisibleTab`.

---

*Compatible Brave, Chrome, Edge et tout navigateur basé sur Chromium (Manifest V3)*
