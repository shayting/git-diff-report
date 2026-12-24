# git-diff-report

用本機 Git 比對兩個 commit，透過 `@pierre/diffs` 產生含語法高亮與左右對照的單一 HTML 報告。

## Demo

下載 repo 後，直接用現代瀏覽器開啟 [淺色示範報告](demo/index.html) 或 [深色示範報告](demo/dark.html)，不需要啟動伺服器。示範使用虛構的商店設定，包含修改、新增、刪除及重新命名的檔案。

「異動檔案」預設收合，原位與下方檔案區塊等寬且沒有陰影，往下捲動至畫面頂端後會切換為滿版置頂工具列。展開後可搜尋、篩選，點選檔名會跳到並展開該檔案的差異；在置頂狀態點選時，清單也會自動收合。可先展開幾個檔案，再捲動查看置頂效果。

修改報告程式後，可重新產生示範檔：

```sh
npm ci
npm run demo
```

示範資料位於 [demo/example.patch](demo/example.patch)，產生程式位於 [scripts/generate-demo.mjs](scripts/generate-demo.mjs)。

## 安裝

需要 Node.js 24 或更新版本，以及已安裝的 Git。解壓縮後，在專案目錄執行：

```sh
npm ci
npm run build
npm link
```

## 使用

在要比對的 Git 專案內執行：

```sh
git-diff-report HEAD~1 HEAD
```

第一個參數是 Before，第二個是 After。可以使用 commit SHA、tag 或分支名稱。報告會輸出到目前目錄的 `git-diff-report.html`。同名檔案已存在時會保留原檔。

預設輸出淺色報告，程式碼高亮使用 `github-light`。加入 `--dark` 可輸出深色報告，使用 `github-dark-default`：

```sh
git-diff-report --dark HEAD~1 HEAD
```

使用支援宣告式 Shadow DOM 的現代瀏覽器開啟報告。報告的 HTML 與樣式都在同一個檔案內，並包含變更中的原始碼。

## 瀏覽報告

報告上方顯示檔案數與新增、刪除行數，Before / After commit 訊息區塊目前隱藏。可依檔名搜尋、依變更類型篩選，或點清單中的檔名跳到並展開左右差異。搜尋重新命名的檔案時，舊檔名和新檔名都可搜尋。

## 更新已連結的版本

如果原本已經跑過 `npm link`，請把新版專案的檔案複製到原本工具目錄，再在該目錄執行 `npm run build`。這次的套件依賴版本相同，原本的全域連結會繼續指向原工具目錄。若解壓縮到不同目錄，請在新目錄依照上方安裝步驟重新連結。
