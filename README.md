# MyTrim

MyTrim is a browser extension for Chrome and Safari that shows IMDb and Rotten Tomatoes ratings on streaming thumbnails and sorts each category independently. On Netflix, it loads more titles from visible rows in batches, so a highly rated title from a later page can move to the front.

## 在 Mac 上試用 Safari 版

建議使用 Safari 18 或更新版本。若已有 `MyTrim-Safari-1.0.0.zip`，請從第 2 步開始。Safari 版與 Chrome 版共用排序和查分程式，使用各自的瀏覽器設定與快取。

1. [下載原始碼](https://github.com/cloudaipro/MyTrim/archive/refs/heads/main.zip) 並解壓縮。在「終端機」切換到 `MyTrim-main` 資料夾，執行 `python3 safari/build.py`。Safari 專用 ZIP 會存放在 `safari/build/`。
2. 在 Mac 的 Safari 打開「設定」→「進階」，啟用「顯示網頁開發者功能」。切換至「開發者」分頁，按 **Add Temporary Extension…**，依提示驗證身分，選取 **`MyTrim-Safari-1.0.0.zip`**。
3. 在 Safari 的「延伸功能」設定中啟用 MyTrim，允許存取要使用的串流網站。開啟該網站，點選工具列上的 MyTrim。若出現「允許 MyTrim 連線查詢評分」，請點選並允許查分網站的權限，再重新整理頁面。
4. 捲動至 Netflix 影片分類列，等待評分載入。切換「各分類高分優先」即可確認排序和還原功能。

Safari 結束執行或經過 24 小時後會移除暫時安裝的延伸功能。若看不到暫時安裝按鈕，可使用下方的 Xcode 方式。[Apple 安裝說明](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension)

### Safari build and Xcode

Run `python3 safari/build.py` from the repository root to create the Safari ZIP. On a Mac with Xcode and Apple's Safari web extension packager, run the following command to generate a Swift project for macOS and iOS.

```sh
python3 safari/build.py --xcode --bundle-id com.example.MyTrim
```

Replace `com.example.MyTrim` with your own unique bundle identifier. Open the generated project in `safari/build/`, choose your signing team for the app and extension targets, then run the app on your target device. Enable MyTrim in Safari and grant access to the streaming site and rating providers. The extension works on web pages opened in Safari. [Apple packaging guide](https://developer.apple.com/documentation/safariservices/packaging-a-web-extension-for-safari)

## 手動安裝到 Chrome

適用於 Windows、macOS 和 Linux 的桌面版 Chrome 119 以上版本。

1. **下載並解壓縮**：[下載 MyTrim ZIP](https://github.com/cloudaipro/MyTrim/archive/refs/heads/main.zip)，解壓縮後將 `MyTrim-main` 資料夾放到打算長期保留的位置。
2. **開啟擴充功能管理頁面**：在 Chrome 網址列輸入 `chrome://extensions/`，按 Enter。
3. **開啟開發人員模式**：打開右上角的「開發人員模式」（Developer mode）開關。
4. **載入 MyTrim**：點選「載入未封裝項目」（Load unpacked），進入 `MyTrim-main`，選取裡面的 **`extension` 資料夾**。選對資料夾後，管理頁面會出現 MyTrim 卡片。
5. **確認安裝成功**：開啟或重新整理 Netflix 首頁，捲動到影片分類列。等待評分載入後，縮圖右上角會顯示可取得的分數，各列會依分數由高到低排列。

點選 Chrome 工具列的拼圖圖示，再點選 MyTrim 旁的圖釘。之後按綠色 **M** 圖示，就能切換「各分類高分優先」或調整評分顯示方式。

**如果 Chrome 顯示無法載入資訊清單**，請確認選取的資料夾內直接包含 `manifest.json`。解壓縮後的路徑應為 `MyTrim-main/extension/manifest.json`。

**手動更新**時，將新版 `extension` 的內容替換到原本的位置，在 `chrome://extensions/` 點選 MyTrim 卡片上的「重新載入」圖示，再重新整理串流網站。Chrome 會直接讀取這個資料夾，安裝後請保留原路徑。

## Install in Chrome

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

MyTrim can reuse ratings already displayed by Trim. For independent lookups it sends title names or identifiers to Wikidata, IMDb suggestions, Agregarr and Rotten Tomatoes as needed. No API key is required. Settings and ratings are stored locally in your browser. Successful lookups are cached for 24 hours. Missing matches and service timeouts can leave some badges blank.

## Tests

Run the ranking tests from the repository root with Node.js 20 or later.

```sh
node --test tests/ranking.test.cjs
```

The tests cover independent category ranking, ties, missing scores, zero percent and titles outside the visible carousel window.
