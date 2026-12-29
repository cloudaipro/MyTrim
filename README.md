# MyTrim

MyTrim is a Chrome extension that shows IMDb and Rotten Tomatoes ratings on streaming thumbnails and sorts each category independently. On Netflix, it loads more titles from visible rows in batches, so a highly rated title from a later page can move to the front.

## Install

1. Download the [source ZIP](https://github.com/cloudaipro/MyTrim/archive/refs/heads/main.zip) and extract it, or clone this repository.
2. Open `chrome://extensions` in Chrome 119 or later and enable **Developer mode**.
3. Click **Load unpacked** and select the **`extension/`** folder containing `manifest.json`.
4. Reload any open streaming tabs. Pin **MyTrim** to the toolbar to access its settings.

The extension runs directly from the folder. Keep it in place after installation. To update, replace the files, click **Reload** on the MyTrim card in Chrome, then refresh your streaming tabs.

## How ranking works

MyTrim multiplies IMDb ratings by ten and compares the result with the Rotten Tomatoes audience percentage. If the audience score is missing, it uses the critics’ percentage. The higher value determines the position within that row.

| IMDb | Rotten Tomatoes | Ranking score |
| ---: | ---: | ---: |
| 8.7 | 72% | 87 |
| 6.3 | 83% | 83 |
| 7.8 | — | 78 |

Ties keep the original order. Titles with one rating use that rating. Unrated titles appear last. Long rows can change order while lookups finish.

## Controls

The settings panel uses Traditional Chinese. Select a streaming service to adjust its settings independently.

- Toggle **各分類高分優先** to switch between high scores first and the original order.
- Choose which rating badges to display and set minimum scores to dim lower-rated titles.
- Press `[` to slow playback or `]` to speed it up.
- Hide the featured banner or open Netflix genre shortcuts from the panel.

## Coverage and data

Netflix supports full-row ranking on compatible carousels. Prime Video, Disney+ and Max support ranking among cards currently loaded on the page. Changes to streaming sites can affect card detection, previews and pagination.

MyTrim can reuse ratings already displayed by Trim. For independent lookups it sends title names or identifiers to Wikidata, IMDb suggestions, Agregarr and Rotten Tomatoes as needed. No API key is required. Settings and ratings are stored locally in Chrome. Successful lookups are cached for 24 hours. Missing matches and service timeouts can leave some badges blank.

## Tests

Run the ranking tests from the repository root with Node.js 20 or later.

```sh
node --test tests/ranking.test.cjs
```

The tests cover independent category ranking, ties, missing scores, zero percent and titles outside the visible carousel window.
