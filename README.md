# Word Peek

Read in a foreign language without leaving your note. Hover a word, or select it, and see its entry from your own offline MDX/MDD dictionaries. Desktop only.

## Features

- Lookup by mouse hover, text selection, text cursor (optional) or command.
- Several dictionaries at once, with their styles, images, audio and cross references.
- Finds base forms ("running" finds "run") when a word has no entry of its own.
- Editing view and reading view. Chinese and Japanese word boundaries are recognised.

    ![Example](image.png)

## Getting started

Word Peek does not include any dictionary. You need your own `.mdx` files.

1. Install and enable **Word Peek** under Settings, Community plugins.
2. In the plugin settings, press **Add MDX files**. MDD files named like the MDX (`x.mdd`, `x.1.mdd`) are found automatically.
3. Open a note and hover a word. A hotkey can be assigned to "Look up selection or word at cursor".

The book icon in the ribbon turns automatic popups on and off.

## Disclosures

- **Files outside your vault:** the plugin reads the dictionary files you choose, which can be anywhere on your computer, and image, style, font and audio files in the same folder as a dictionary. It only reads them. It does this so large dictionaries do not have to be copied into your vault.
- **Network:** none. No telemetry. Remote images and styles referenced by a dictionary are removed. A web link inside an entry opens in your browser only if you click it.
- **Dictionary content:** entries are sanitized and their scripts are removed.

## Limits

- It is a dictionary, not a sentence translator. For a sentence it offers each word.
- Registration-code protected MDX files cannot be opened.
- `.spx` (Speex) audio cannot be played.
- Base forms are guessed for English and simple elisions (`l'homme`) only.
- Dictionaries are held in memory. Very large ones take a few seconds to load.

## Develop

    npm ci
    npm run lint
    npm run build
    npm test                      # needs Microsoft Edge
    node install.mjs <vault>

## License and credits

Released under the [MIT License](LICENSE).

- [js-mdict](https://github.com/terasum/js-mdict) 6.0.8 by terasum, MIT. Reads MDX and MDD files. Its LZO module is under the GPL, so the build replaces it with `src/lzo.ts`. Version 7 and later are AGPL, so do not upgrade.
- [DOMPurify](https://github.com/cure53/DOMPurify) by Cure53, Apache-2.0 or MPL-2.0. Sanitizes entries.

Full notices are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
