# 📸 FullPage Screenshot — Extension Brave / Chrome

Capture la **page entière** (même la partie non visible) et sauvegarde automatiquement le fichier avec un nom structuré :

```
nom-du-site_AAAAMMJJ_HHMMSS.png
```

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
6. Le fichier est automatiquement téléchargé dans votre dossier de téléchargements

---

## 📋 Fonctionnement technique

L'extension fonctionne par **défilement automatique** :
1. Elle fait défiler la page par sections (tuiles)
2. À chaque position, elle capture la zone visible via `chrome.tabs.captureVisibleTab`
3. Toutes les tuiles sont assemblées sur un `<canvas>` HTML5
4. Le canvas est exporté au format choisi et téléchargé

Cette méthode est compatible avec les sites qui utilisent le **chargement paresseux** (lazy loading) des images, car chaque zone est réellement affichée avant d'être capturée.

---

## ⚠️ Limitations connues

- Les éléments **`position: fixed`** (barres de navigation, cookies banners…) apparaissent sur toutes les tuiles → ils seront répétés. Une future version pourra les masquer temporairement.
- Les **animations CSS/JS** seront figées à l'état de chaque tuile au moment de la capture.
- Sur les pages très longues (> 15 000 px), le canvas peut atteindre la limite mémoire du navigateur.
- Les pages nécessitant une **authentification** peuvent avoir des restrictions sur `captureVisibleTab`.

---

## 📁 Structure des fichiers

```
screenshot-extension/
├── manifest.json      — Configuration de l'extension (MV3)
├── popup.html         — Interface utilisateur
├── popup.js           — Logique de l'interface
├── capture.js         — Script de capture (injecté dans la page)
├── background.js      — Service Worker (captureVisibleTab)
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
| `scripting` | Injecter le script de capture |
| `downloads` | Sauvegarder le fichier |
| `tabs` | Capturer la zone visible |

---

*Compatible Brave, Chrome, Edge et tout navigateur basé sur Chromium (Manifest V3)*
